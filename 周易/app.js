// 周易六十四卦詳解 — 互動核心邏輯（銅錢頭尾起卦、朱熹變占、六十四卦全解、八卦速查矩陣）
(function () {
  'use strict';

  const TRIGRAM_ORDER = ['乾', '兌', '離', '震', '巽', '坎', '艮', '坤'];
  const LINE_TITLES = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];
  const THROW_ORDINALS = ['第一次', '第二次', '第三次', '第四次', '第五次', '第六次'];
  const HISTORY_KEY = 'zhouyi_divination_history_v1';

  // 初始化每卦的 6-bit 編碼（由下而上：初爻=0 .. 上爻=5）並建立索引
  const HEX_BY_ID = new Map();
  const HEX_BY_BITS = new Map();
  const HEX_BY_NAME = new Map();
  const HEX_BY_PAIR = new Map();

  window.HEXAGRAMS.forEach((hex) => {
    const lowerBits = window.TRIGRAMS[hex.lower].bits;
    const upperBits = window.TRIGRAMS[hex.upper].bits;
    hex.bits = lowerBits + upperBits;
    HEX_BY_ID.set(hex.id, hex);
    HEX_BY_BITS.set(hex.bits, hex);
    HEX_BY_NAME.set(hex.name, hex);
    HEX_BY_PAIR.set(`${hex.upper}_${hex.lower}`, hex);
  });

  // 應用程式狀態
  const state = {
    coinRule: 'traditional', // 'traditional': 頭(字)=2陰, 尾(背)=3陽 | 'modern': 頭(正)=3陽, 尾(反)=2陰
    throws: Array.from({ length: 6 }, () => [null, null, null]),
    isAnimating: false,
    currentModalId: 1,
    lastSavedSignature: null
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getFortuneClass(fortune) {
    if (fortune === '上上卦') return 'fortune-upper';
    if (fortune === '中上卦' || fortune === '上中卦') return 'fortune-mid-up';
    if (fortune === '中中卦') return 'fortune-mid';
    return 'fortune-low';
  }

  function getHuGua(hex) {
    const b = hex.bits;
    const huBits = b[1] + b[2] + b[3] + b[2] + b[3] + b[4];
    return HEX_BY_BITS.get(huBits);
  }

  function getCuoGua(hex) {
    const cuoBits = hex.bits.split('').map((c) => (c === '1' ? '0' : '1')).join('');
    return HEX_BY_BITS.get(cuoBits);
  }

  function getZongGua(hex) {
    const zongBits = hex.bits.split('').reverse().join('');
    return HEX_BY_BITS.get(zongBits);
  }

  // 將 6-bit 轉為直覺的陰陽符號文字（由下而上）
  function formatYinYangSymbols(bits) {
    return bits.split('').map((b) => (b === '1' ? '⚊' : '⚋')).join(' ');
  }

  // 計算單一爻結果（根據頭／尾規則）
  function evaluateThrow(coins, rule) {
    if (coins.some((c) => c === null)) return null;
    const headVal = rule === 'traditional' ? 2 : 3;
    const tailVal = rule === 'traditional' ? 3 : 2;
    const sum = coins.reduce((acc, c) => acc + (c === 'H' ? headVal : tailVal), 0);
    const headCount = coins.filter((c) => c === 'H').length;
    const tailCount = 3 - headCount;

    if (sum === 9) {
      return { sum: 9, name: '老陽（重）', short: '老陽 ○', bit: '1', changedBit: '0', moving: true, isYang: true, mark: '○', headCount, tailCount };
    }
    if (sum === 7) {
      return { sum: 7, name: '少陽（單）', short: '少陽', bit: '1', changedBit: '1', moving: false, isYang: true, mark: '', headCount, tailCount };
    }
    if (sum === 8) {
      return { sum: 8, name: '少陰（拆）', short: '少陰', bit: '0', changedBit: '0', moving: false, isYang: false, mark: '', headCount, tailCount };
    }
    return { sum: 6, name: '老陰（交）', short: '老陰 ×', bit: '0', changedBit: '1', moving: true, isYang: false, mark: '×', headCount, tailCount };
  }

  // 生成六爻視覺卦畫（從上爻到初爻）
  function buildHexBarsHtml(bitsOrLines, isEvalArray) {
    let html = '';
    for (let i = 5; i >= 0; i--) {
      if (isEvalArray) {
        const ev = bitsOrLines[i];
        if (!ev) {
          html += `
            <div class="yao-bar-row">
              <div class="yao-bar-svg"><div class="yao-bar-empty"></div></div>
              <span class="yao-mark"></span>
            </div>`;
        } else {
          const movingCls = ev.moving ? 'yao-bar-moving' : '';
          const bar = ev.bit === '1'
            ? '<div class="yao-bar-solid"></div>'
            : '<div class="yao-bar-broken"><span></span><span></span></div>';
          html += `
            <div class="yao-bar-row ${movingCls}">
              <div class="yao-bar-svg">${bar}</div>
              <span class="yao-mark">${ev.mark}</span>
            </div>`;
        }
      } else {
        const bit = bitsOrLines[i];
        const bar = bit === '1'
          ? '<div class="yao-bar-solid"></div>'
          : '<div class="yao-bar-broken"><span></span><span></span></div>';
        html += `
          <div class="yao-bar-row">
            <div class="yao-bar-svg">${bar}</div>
          </div>`;
      }
    }
    return html;
  }

  // 渲染頭／尾規則圖例
  function renderRuleLegend() {
    const legendEl = document.getElementById('rule-legend');
    const isTrad = state.coinRule === 'traditional';
    const items = isTrad
      ? [
          { label: '三尾（三背）= 9', res: '老陽 ⚊○（動）', moving: true },
          { label: '一尾兩頭 = 7', res: '少陽 ⚊（靜）', moving: false },
          { label: '兩尾一頭 = 8', res: '少陰 ⚋（靜）', moving: false },
          { label: '三頭（三字）= 6', res: '老陰 ⚋×（動）', moving: true }
        ]
      : [
          { label: '三頭（三正）= 9', res: '老陽 ⚊○（動）', moving: true },
          { label: '一頭兩尾 = 7', res: '少陽 ⚊（靜）', moving: false },
          { label: '兩頭一尾 = 8', res: '少陰 ⚋（靜）', moving: false },
          { label: '三尾（三反）= 6', res: '老陰 ⚋×（動）', moving: true }
        ];

    legendEl.innerHTML = items.map((item) => `
      <div class="legend-chip ${item.moving ? 'moving' : ''}">
        <strong>${item.res}</strong>
        <span>${item.label}</span>
      </div>
    `).join('');

    document.getElementById('rule-traditional').classList.toggle('active', isTrad);
    document.getElementById('rule-modern').classList.toggle('active', !isTrad);

    const cardTrad = document.getElementById('ref-card-traditional');
    const cardMod = document.getElementById('ref-card-modern');
    if (cardTrad && cardMod) {
      cardTrad.classList.toggle('active', isTrad);
      cardMod.classList.toggle('active', !isTrad);
      document.getElementById('ref-status-traditional').textContent = isTrad ? '目前使用' : '點擊切換';
      document.getElementById('ref-status-modern').textContent = !isTrad ? '目前使用' : '點擊切換';
    }
  }

  function renderCoinInner(val) {
    const isTrad = state.coinRule === 'traditional';
    if (val === 'H') {
      const src = isTrad ? 'images/ancient_head.jpg' : 'images/modern_head.jpg';
      const alt = isTrad ? '古銅錢頭（字面）' : '現代硬幣頭（正面）';
      return `<img src="${src}" alt="${alt}" class="coin-disc-img"><span class="coin-disc-tag">頭</span>`;
    }
    if (val === 'T') {
      const src = isTrad ? 'images/ancient_tail.jpg' : 'images/modern_tail.jpg';
      const alt = isTrad ? '古銅錢尾（背面）' : '現代硬幣尾（反面）';
      return `<img src="${src}" alt="${alt}" class="coin-disc-img"><span class="coin-disc-tag">尾</span>`;
    }
    return `<span class="coin-hole"></span>`;
  }

  function getNextUnsetRow() {
    for (let i = 0; i < 6; i++) {
      if (state.throws[i].some((c) => c === null)) return i;
    }
    return -1;
  }

  // 渲染 6 列銅錢選擇介面（畫面上方為上爻，下方為初爻）
  function renderThrowsStack(animatingRows = []) {
    const stackEl = document.getElementById('throws-stack');
    const nextRow = getNextUnsetRow();
    let html = '';

    for (let rowIdx = 5; rowIdx >= 0; rowIdx--) {
      const coins = state.throws[rowIdx];
      const ev = evaluateThrow(coins, state.coinRule);
      const isNext = rowIdx === nextRow;
      const rowClasses = ['throw-row'];
      if (isNext) rowClasses.push('next-step');
      if (ev) rowClasses.push('complete');
      if (ev && ev.moving) rowClasses.push('is-moving');

      const coinsHtml = coins.map((c, cIdx) => {
        const discCls = c === 'H' ? 'head' : c === 'T' ? 'tail' : 'unset';
        const flipCls = animatingRows.includes(rowIdx) ? 'flipping' : '';
        const titleTxt = c === 'H' ? '目前：頭（正面），點擊切換' : c === 'T' ? '目前：尾（反面），點擊切換' : '尚未選擇，點擊設為頭或尾';
        return `
          <div class="coin-unit">
            <button type="button" class="coin-disc ${discCls} ${flipCls}"
              data-action="cycle-coin" data-row="${rowIdx}" data-coin="${cIdx}"
              title="${titleTxt}" aria-label="${LINE_TITLES[rowIdx]}第${cIdx + 1}枚硬幣">
              ${renderCoinInner(c)}
            </button>
            <div class="ht-toggle" role="group" aria-label="${LINE_TITLES[rowIdx]}第${cIdx + 1}枚頭尾選擇">
              <button type="button" class="ht-btn ${c === 'H' ? 'active-head' : ''}"
                data-action="set-coin" data-row="${rowIdx}" data-coin="${cIdx}" data-val="H">頭</button>
              <button type="button" class="ht-btn ${c === 'T' ? 'active-tail' : ''}"
                data-action="set-coin" data-row="${rowIdx}" data-coin="${cIdx}" data-val="T">尾</button>
            </div>
          </div>
        `;
      }).join('');

      let badgeHtml = '<span class="yao-badge">待選擇</span>';
      if (ev) {
        const badgeCls = ev.moving ? 'moving' : ev.isYang ? 'yang' : 'yin';
        badgeHtml = `<span class="yao-badge ${badgeCls}">${ev.short}（${ev.sum}）</span>`;
      }

      html += `
        <div class="${rowClasses.join(' ')}">
          <div class="throw-meta">
            <span class="throw-label">${LINE_TITLES[rowIdx]}</span>
            <span class="throw-order">${THROW_ORDINALS[rowIdx]}${isNext ? '・待擲' : ''}</span>
          </div>
          <div class="coins-group">${coinsHtml}</div>
          <div class="throw-result">
            ${badgeHtml}
            <button type="button" class="row-toss-btn" data-action="toss-row" data-row="${rowIdx}">🎲 擲此爻</button>
          </div>
        </div>
      `;
    }

    stackEl.innerHTML = html;
    updatePreviewAndReading();
  }

  // 更新右側即時卦畫預覽與完整解卦結果
  function updatePreviewAndReading(saveIfNew = false) {
    const evals = state.throws.map((coins) => evaluateThrow(coins, state.coinRule));
    const completedCount = evals.filter(Boolean).length;

    document.getElementById('toss-progress').textContent = `已完成 ${completedCount} / 6 爻`;
    document.getElementById('live-hex-bars').innerHTML = buildHexBarsHtml(evals, true);

    const statusEl = document.getElementById('live-status-text');
    const mainNameEl = document.getElementById('preview-main-name');
    const mainSubEl = document.getElementById('preview-main-sub');
    const changedNameEl = document.getElementById('preview-changed-name');
    const changedSubEl = document.getElementById('preview-changed-sub');
    const scrollBtn = document.getElementById('btn-scroll-reading');
    const readingContainer = document.getElementById('reading-result-container');

    if (completedCount < 6) {
      statusEl.textContent = completedCount === 0
        ? '請從「初爻（第一次）」開始選擇頭／尾，或點擊「一鍵連擲六次」'
        : `已排定 ${completedCount} 爻，還差 ${6 - completedCount} 爻即可成卦`;
      mainNameEl.textContent = '尚未成卦';
      mainSubEl.textContent = '尚須完成六爻';
      changedNameEl.textContent = '尚未成卦';
      changedSubEl.textContent = '自動計算動爻';
      scrollBtn.style.display = 'none';
      readingContainer.style.display = 'none';
      return;
    }

    const mainBits = evals.map((e) => e.bit).join('');
    const changedBits = evals.map((e) => e.changedBit).join('');
    const mainHex = HEX_BY_BITS.get(mainBits);
    const changedHex = HEX_BY_BITS.get(changedBits);
    const huHex = getHuGua(mainHex);
    const movingIndices = evals.map((e, idx) => (e.moving ? idx : -1)).filter((idx) => idx !== -1);

    statusEl.innerHTML = movingIndices.length === 0
      ? `成卦完成！此卦為 <strong>靜卦（無動爻）</strong>`
      : `成卦完成！共 <strong>${movingIndices.length} 個動爻</strong>（${movingIndices.map((i) => LINE_TITLES[i]).join('、')}）`;

    mainNameEl.textContent = `${mainHex.symbol} ${mainHex.fullName}`;
    mainSubEl.textContent = `第 ${mainHex.id} 卦・${mainHex.fortune}`;

    if (movingIndices.length === 0) {
      changedNameEl.textContent = '無變卦（靜卦）';
      changedSubEl.textContent = '以本卦卦辭論斷';
    } else {
      changedNameEl.textContent = `${changedHex.symbol} ${changedHex.fullName}`;
      changedSubEl.textContent = `第 ${changedHex.id} 卦・${changedHex.fortune}`;
    }

    scrollBtn.style.display = 'inline-flex';
    renderFullReading(mainHex, huHex, changedHex, evals, movingIndices);
    readingContainer.style.display = 'block';

    if (saveIfNew) {
      saveHistoryRecord(mainHex, changedHex, movingIndices);
    }
  }

  // 朱熹《易學啟蒙》變占法自動斷卦
  function buildZhuxiInterpretation(mainHex, changedHex, movingIndices) {
    const count = movingIndices.length;
    const allIndices = [0, 1, 2, 3, 4, 5];
    const staticIndices = allIndices.filter((i) => !movingIndices.includes(i));

    if (count === 0) {
      return {
        ruleLabel: '零動爻（靜卦）・看本卦卦辭',
        guide: '六爻皆靜，局勢穩定未生劇烈轉折，依朱熹變占法應以「本卦卦辭」與「大象傳」為核心斷語。',
        quotes: [
          { title: `【本卦・${mainHex.fullName} 卦辭】`, classical: mainHex.guaCi, explain: mainHex.summary },
          { title: `【大象傳】`, classical: mainHex.xiangZhuan, explain: `核心意涵：${mainHex.keyword}（${mainHex.fortune}）。` }
        ],
        highlightMain: [],
        highlightChanged: []
      };
    }

    if (count === 1) {
      const idx = movingIndices[0];
      const yao = mainHex.yaos[idx];
      return {
        ruleLabel: `一動爻（${LINE_TITLES[idx]}動）・看本卦動爻爻辭`,
        guide: `單一動爻最為明確，依朱熹變占法專注「本卦 ${yao.pos}」之爻辭作為核心指引，並以變卦「${changedHex.fullName}」作為發展背景。`,
        quotes: [
          { title: `【主斷・本卦 ${mainHex.fullName} ${yao.pos}】`, classical: `${yao.pos}：${yao.text}`, explain: yao.explain }
        ],
        highlightMain: [idx],
        highlightChanged: []
      };
    }

    if (count === 2) {
      const [low, high] = movingIndices;
      const yaoHigh = mainHex.yaos[high];
      const yaoLow = mainHex.yaos[low];
      return {
        ruleLabel: `兩動爻（${LINE_TITLES[low]}、${LINE_TITLES[high]}動）・以上爻為主`,
        guide: `共有兩個變爻，依朱熹變占法以本卦兩動爻合參，並以位居上方的「${yaoHigh.pos}」為主、下方的「${yaoLow.pos}」為輔。`,
        quotes: [
          { title: `【主斷・上動爻 ${mainHex.fullName} ${yaoHigh.pos}】`, classical: `${yaoHigh.pos}：${yaoHigh.text}`, explain: yaoHigh.explain },
          { title: `【輔斷・下動爻 ${mainHex.fullName} ${yaoLow.pos}】`, classical: `${yaoLow.pos}：${yaoLow.text}`, explain: yaoLow.explain }
        ],
        highlightMain: [low, high],
        highlightChanged: []
      };
    }

    if (count === 3) {
      return {
        ruleLabel: '三動爻・本卦與變卦卦辭合參',
        guide: `三爻齊動代表局勢處於顯著轉折過渡期，依朱熹變占法不看單爻，而以「本卦卦辭（現狀／貞）」與「變卦卦辭（趨勢／悔）」兩頭合參。`,
        quotes: [
          { title: `【現狀（貞）・本卦 ${mainHex.fullName} 卦辭】`, classical: mainHex.guaCi, explain: mainHex.summary },
          { title: `【未來趨勢（悔）・變卦 ${changedHex.fullName} 卦辭】`, classical: changedHex.guaCi, explain: changedHex.summary }
        ],
        highlightMain: movingIndices,
        highlightChanged: []
      };
    }

    if (count === 4) {
      const [lowStatic, highStatic] = staticIndices;
      const yaoLow = changedHex.yaos[lowStatic];
      const yaoHigh = changedHex.yaos[highStatic];
      return {
        ruleLabel: `四動爻・看變卦兩靜爻（以下爻為主）`,
        guide: `四爻皆動變化過半，改以變卦「${changedHex.fullName}」為重心，觀其兩個不變之爻，並以位居下方的「${yaoLow.pos}」為主、「${yaoHigh.pos}」為輔。`,
        quotes: [
          { title: `【主斷・變卦 ${changedHex.fullName} ${yaoLow.pos}】`, classical: `${yaoLow.pos}：${yaoLow.text}`, explain: yaoLow.explain },
          { title: `【輔斷・變卦 ${changedHex.fullName} ${yaoHigh.pos}】`, classical: `${yaoHigh.pos}：${yaoHigh.text}`, explain: yaoHigh.explain }
        ],
        highlightMain: movingIndices,
        highlightChanged: [lowStatic, highStatic]
      };
    }

    if (count === 5) {
      const sIdx = staticIndices[0];
      const yao = changedHex.yaos[sIdx];
      return {
        ruleLabel: `五動爻・看變卦唯一靜爻（${LINE_TITLES[sIdx]}）`,
        guide: `五爻俱變、唯餘一爻不變，依朱熹變占法直接以變卦「${changedHex.fullName}」中唯一不動之「${yao.pos}」爻辭作為斷卦核心。`,
        quotes: [
          { title: `【主斷・變卦 ${changedHex.fullName} ${yao.pos}】`, classical: `${yao.pos}：${yao.text}`, explain: yao.explain }
        ],
        highlightMain: movingIndices,
        highlightChanged: [sIdx]
      };
    }

    if (mainHex.extraYao) {
      return {
        ruleLabel: `六爻全變・看「${mainHex.extraYao.pos}」`,
        guide: `六爻皆動且本卦為「${mainHex.fullName}」，依《周易》特例與朱熹變占法，直接以「${mainHex.extraYao.pos}」斷之，並參考變卦「${changedHex.fullName}」。`,
        quotes: [
          { title: `【主斷・${mainHex.fullName} ${mainHex.extraYao.pos}】`, classical: `${mainHex.extraYao.pos}：${mainHex.extraYao.text}`, explain: mainHex.extraYao.explain },
          { title: `【參考・變卦 ${changedHex.fullName} 卦辭】`, classical: changedHex.guaCi, explain: changedHex.summary }
        ],
        highlightMain: allIndices,
        highlightChanged: []
      };
    }

    return {
      ruleLabel: '六爻全變・看變卦卦辭',
      guide: `六爻全面翻轉、物極必反，依朱熹變占法直接以變卦「${changedHex.fullName}」的整體卦辭與大象傳論斷。`,
      quotes: [
        { title: `【主斷・變卦 ${changedHex.fullName} 卦辭】`, classical: changedHex.guaCi, explain: changedHex.summary },
        { title: `【大象傳】`, classical: changedHex.xiangZhuan, explain: `核心意涵：${changedHex.keyword}（${changedHex.fortune}）。` }
      ],
      highlightMain: allIndices,
      highlightChanged: []
    };
  }

  // 渲染完整排盤與解卦報告
  function renderFullReading(mainHex, huHex, changedHex, evals, movingIndices) {
    const container = document.getElementById('reading-result-container');
    const question = document.getElementById('divination-question').value.trim();
    const zhuxi = buildZhuxiInterpretation(mainHex, changedHex, movingIndices);
    const hasChange = movingIndices.length > 0;

    const mainUpper = window.TRIGRAMS[mainHex.upper];
    const mainLower = window.TRIGRAMS[mainHex.lower];
    const huUpper = window.TRIGRAMS[huHex.upper];
    const huLower = window.TRIGRAMS[huHex.lower];
    const chUpper = window.TRIGRAMS[changedHex.upper];
    const chLower = window.TRIGRAMS[changedHex.lower];

    const quotesHtml = zhuxi.quotes.map((q) => `
      <div class="classical-quote">
        <div style="font-size:0.84rem; color:var(--cinnabar); font-family:var(--font-sans); margin-bottom:0.25rem;">${escapeHtml(q.title)}</div>
        <div>${escapeHtml(q.classical)}</div>
        <div style="font-family:var(--font-sans); font-size:0.92rem; font-weight:400; color:var(--ink-secondary); margin-top:0.35rem;">
          ${escapeHtml(q.explain)}
        </div>
      </div>
    `).join('');

    const displayHexForLines = (movingIndices.length === 4 || movingIndices.length === 5) ? changedHex : mainHex;
    const highlightLines = (movingIndices.length === 4 || movingIndices.length === 5) ? zhuxi.highlightChanged : zhuxi.highlightMain;
    const linesHeading = (movingIndices.length === 4 || movingIndices.length === 5)
      ? `變卦【${changedHex.fullName}】六爻詳解（紅框標示為朱熹法主要參考靜爻）`
      : `本卦【${mainHex.fullName}】六爻詳解${movingIndices.length > 0 ? '（紅框標示為本次動爻）' : ''}`;

    const yaosHtml = displayHexForLines.yaos.map((y, idx) => {
      const isHi = highlightLines.includes(idx);
      const isMoveTag = (displayHexForLines === mainHex && movingIndices.includes(idx))
        ? ' <span style="color:var(--cinnabar); font-size:0.78rem;">● 動爻</span>'
        : '';
      return `
        <div class="yao-item ${isHi ? 'highlight-yao' : ''}">
          <div class="yao-pos-tag">${y.pos}</div>
          <div>
            <div class="yao-classical">${escapeHtml(y.text)}${isMoveTag}</div>
            <div class="yao-explain">${escapeHtml(y.explain)}</div>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="card">
        <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.75rem; margin-bottom:1.1rem;">
          <div>
            <h2 class="section-heading" style="margin-bottom:0.15rem;">
              <span class="accent-dot"></span>
              起卦排盤結果與詳解
            </h2>
            ${question ? `<p style="font-size:0.92rem; color:var(--gold); font-weight:600;">所問之事：${escapeHtml(question)}</p>` : ''}
          </div>
          <span class="fortune-pill ${getFortuneClass(mainHex.fortune)}">本卦：${mainHex.fortune}・${mainHex.keyword}</span>
        </div>

        <!-- 三卦並列：本卦・互卦・變卦 -->
        <div class="reading-hero">
          <div class="gua-summary-card primary-card">
            <span class="gua-role-tag">本卦（當前現狀）</span>
            <div class="gua-unicode">${mainHex.symbol}</div>
            <div class="gua-title-lg">第 ${mainHex.id} 卦・${mainHex.fullName}</div>
            <div class="gua-meta-line">上${mainUpper.name}${mainUpper.nature} 下${mainLower.name}${mainLower.nature}・${mainHex.palace}（${mainHex.element}）</div>
            <span class="fortune-pill ${getFortuneClass(mainHex.fortune)}" style="margin-bottom:0.75rem;">${mainHex.fortune}・${mainHex.keyword}</span>
            <button type="button" class="btn btn-sm" data-open-hex="${mainHex.id}">查閱【${mainHex.fullName}】全解</button>
          </div>

          <div class="gua-summary-card">
            <span class="gua-role-tag">互卦（演變過程）</span>
            <div class="gua-unicode">${huHex.symbol}</div>
            <div class="gua-title-lg">第 ${huHex.id} 卦・${huHex.fullName}</div>
            <div class="gua-meta-line">上${huUpper.name}${huUpper.nature} 下${huLower.name}${huLower.nature}・${huHex.palace}（${huHex.element}）</div>
            <span class="fortune-pill ${getFortuneClass(huHex.fortune)}" style="margin-bottom:0.75rem;">${huHex.fortune}・${huHex.keyword}</span>
            <button type="button" class="btn btn-sm" data-open-hex="${huHex.id}">查閱【${huHex.fullName}】全解</button>
          </div>

          <div class="gua-summary-card">
            <span class="gua-role-tag">${hasChange ? '變卦／之卦（未來趨勢）' : '變卦（六爻皆靜無變）'}</span>
            <div class="gua-unicode">${changedHex.symbol}</div>
            <div class="gua-title-lg">${hasChange ? `第 ${changedHex.id} 卦・${changedHex.fullName}` : '靜卦無變'}</div>
            <div class="gua-meta-line">${hasChange ? `上${chUpper.name}${chUpper.nature} 下${chLower.name}${chLower.nature}・${changedHex.palace}（${changedHex.element}）` : '六爻穩定不變，專看本卦'}</div>
            <span class="fortune-pill ${getFortuneClass(changedHex.fortune)}" style="margin-bottom:0.75rem;">${hasChange ? `${changedHex.fortune}・${changedHex.keyword}` : '守正安穩'}</span>
            <button type="button" class="btn btn-sm" data-open-hex="${changedHex.id}">查閱【${changedHex.fullName}】全解</button>
          </div>
        </div>

        <!-- 三卦作用與推算方式中文說明 -->
        <details class="tri-explain-details">
          <summary>💡 什麼是「本卦・互卦・變卦」？怎麼推算？</summary>
          <div class="tri-explain-grid">
            <div class="tri-explain-card">
              <h4>一・本卦（現狀與起點）</h4>
              <p><strong>作用：</strong>反映當下的處境、問題本質與出發點，是整個解卦的基準。</p>
              <p><strong>推算方式：</strong>由本次六次擲幣由下而上（初爻至上爻）直接排成；7 與 9 畫陽爻 ⚊，6 與 8 畫陰爻 ⚋。</p>
              <span class="formula-pill">本次六爻（由下而上）：${formatYinYangSymbols(mainHex.bits)}</span>
            </div>
            <div class="tri-explain-card">
              <h4>二・互卦（過程與內在演變）</h4>
              <p><strong>作用：</strong>揭示表象之下潛藏的轉折、中段發展過程與看不見的內部因素。</p>
              <p><strong>推算方式：</strong>抽去本卦初爻與上爻，取第 <strong>2、3、4 爻</strong>作下卦，第 <strong>3、4、5 爻</strong>作上卦。</p>
              <span class="formula-pill">下互 ${huLower.name}${huLower.symbol}（2-3-4爻）・上互 ${huUpper.name}${huUpper.symbol}（3-4-5爻）</span>
            </div>
            <div class="tri-explain-card">
              <h4>三・變卦／之卦（未來趨勢）</h4>
              <p><strong>作用：</strong>顯示動爻變化後的未來走向與最終結果；若無動爻則為靜卦。</p>
              <p><strong>推算方式：</strong>將本卦動爻陰陽反轉（老陽 9 → 陰 ⚋、老陰 6 → 陽 ⚊），靜爻不變。</p>
              <span class="formula-pill">${hasChange ? `本次翻轉動爻：${movingIndices.map((i) => LINE_TITLES[i]).join('、')}` : '本次無動爻，故為靜卦無變'}</span>
            </div>
          </div>
        </details>

        <!-- 朱熹變占法斷卦核心 -->
        <div class="zhuxi-box">
          <div class="zhuxi-header">
            <div class="zhuxi-title">📜 朱熹《易學啟蒙》變占斷卦核心指引</div>
            <span class="zhuxi-rule-badge">${escapeHtml(zhuxi.ruleLabel)}</span>
          </div>
          <p style="font-size:0.92rem; color:var(--ink-secondary);">${escapeHtml(zhuxi.guide)}</p>
          ${quotesHtml}
        </div>

        <!-- 本卦分類運勢指引 -->
        <h3 class="section-heading" style="font-size:1.12rem;">
          <span class="accent-dot"></span>
          本卦【${mainHex.fullName}】白話詳解與各方面運勢指引
        </h3>
        <p style="font-size:0.94rem; color:var(--ink-primary); margin-bottom:0.6rem;">
          <strong>卦辭：</strong>${escapeHtml(mainHex.guaCi)}<br>
          <strong>大象：</strong>${escapeHtml(mainHex.xiangZhuan)}
        </p>
        <p style="font-size:0.93rem; color:var(--ink-secondary);">${escapeHtml(mainHex.summary)}</p>

        <div class="aspects-grid">
          <div class="aspect-card"><h4>🏛️ 事業與前程</h4><p>${escapeHtml(mainHex.aspects.career)}</p></div>
          <div class="aspect-card"><h4>💰 財運與經商</h4><p>${escapeHtml(mainHex.aspects.wealth)}</p></div>
          <div class="aspect-card"><h4>💞 感情與人際</h4><p>${escapeHtml(mainHex.aspects.love)}</p></div>
          <div class="aspect-card"><h4>🧭 決策與處世建議</h4><p>${escapeHtml(mainHex.aspects.advice)}</p></div>
        </div>

        <!-- 六爻詳解 -->
        <h3 class="section-heading" style="font-size:1.12rem;">
          <span class="accent-dot"></span>
          ${linesHeading}
        </h3>
        <div class="yaos-list">
          ${yaosHtml}
          ${displayHexForLines.extraYao ? `
            <div class="yao-item ${movingIndices.length === 6 ? 'highlight-yao' : ''}">
              <div class="yao-pos-tag">${displayHexForLines.extraYao.pos}</div>
              <div>
                <div class="yao-classical">${escapeHtml(displayHexForLines.extraYao.text)}</div>
                <div class="yao-explain">${escapeHtml(displayHexForLines.extraYao.explain)}</div>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  // 歷史紀錄讀寫
  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveHistoryRecord(mainHex, changedHex, movingIndices) {
    const question = document.getElementById('divination-question').value.trim();
    const signature = JSON.stringify({ rule: state.coinRule, throws: state.throws, q: question });
    if (signature === state.lastSavedSignature) return;
    state.lastSavedSignature = signature;

    const now = new Date();
    const timeStr = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const entry = {
      id: Date.now(),
      time: timeStr,
      question: question || '未填寫所問之事',
      coinRule: state.coinRule,
      throws: state.throws.map((r) => [...r]),
      mainName: mainHex.fullName,
      mainSymbol: mainHex.symbol,
      changedName: movingIndices.length ? changedHex.fullName : '靜卦',
      movingCount: movingIndices.length
    };

    try {
      const list = loadHistory();
      list.unshift(entry);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 15)));
    } catch {
      // ignore
    }
    renderHistoryList();
  }

  function renderHistoryList() {
    const listEl = document.getElementById('history-list');
    const items = loadHistory();
    if (!items.length) {
      listEl.innerHTML = `<div style="font-size:0.84rem; color:var(--ink-muted); text-align:center; padding:0.75rem 0;">尚無起卦紀錄，完成六次投擲或選擇後將自動保存。</div>`;
      return;
    }

    listEl.innerHTML = items.map((item, idx) => `
      <div class="history-item" data-history-index="${idx}" title="點擊載入此筆起卦紀錄">
        <div>
          <div class="history-item-title">${item.mainSymbol} ${escapeHtml(item.mainName)} ${item.movingCount ? `→ ${escapeHtml(item.changedName)}` : '（靜卦）'}</div>
          <div class="history-item-meta">${escapeHtml(item.question)} ・ ${escapeHtml(item.time)}</div>
        </div>
        <span style="font-size:0.76rem; color:var(--gold); white-space:nowrap;">載入 →</span>
      </div>
    `).join('');
  }

  function randomThreeCoins() {
    return [0, 1, 2].map(() => (Math.random() < 0.5 ? 'H' : 'T'));
  }

  function tossSingleRow(rowIdx) {
    state.throws[rowIdx] = randomThreeCoins();
    state.lastSavedSignature = null;
    renderThrowsStack([rowIdx]);
    if (getNextUnsetRow() === -1) {
      updatePreviewAndReading(true);
    }
  }

  function tossNextRow() {
    if (state.isAnimating) return;
    let next = getNextUnsetRow();
    if (next === -1) {
      state.throws = Array.from({ length: 6 }, () => [null, null, null]);
      next = 0;
    }
    tossSingleRow(next);
  }

  function tossAllSixRows() {
    if (state.isAnimating) return;
    state.isAnimating = true;
    state.throws = Array.from({ length: 6 }, () => [null, null, null]);
    state.lastSavedSignature = null;
    renderThrowsStack();

    let step = 0;
    const timer = setInterval(() => {
      state.throws[step] = randomThreeCoins();
      renderThrowsStack([step]);
      step++;
      if (step >= 6) {
        clearInterval(timer);
        state.isAnimating = false;
        updatePreviewAndReading(true);
      }
    }, 170);
  }

  function resetCoins() {
    if (state.isAnimating) return;
    state.throws = Array.from({ length: 6 }, () => [null, null, null]);
    state.lastSavedSignature = null;
    renderThrowsStack();
  }

  // ==================== TAB 2: 六十四卦總覽 ====================
  function renderEncyclopedia() {
    const query = document.getElementById('search-input').value.trim().toLowerCase();
    const section = document.getElementById('filter-section').value;
    const palace = document.getElementById('filter-palace').value;
    const fortune = document.getElementById('filter-fortune').value;

    const filtered = window.HEXAGRAMS.filter((h) => {
      if (section !== 'all' && h.section !== section) return false;
      if (palace !== 'all' && h.palace !== palace) return false;
      if (fortune !== 'all' && h.fortune !== fortune) return false;
      if (!query) return true;
      const haystack = `${h.id} ${h.name} ${h.fullName} ${h.pinyin} ${h.keyword} ${h.guaCi} ${h.xiangZhuan} ${h.palace} ${h.fortune}`.toLowerCase();
      return haystack.includes(query);
    });

    document.getElementById('encyclopedia-count').textContent = `顯示 ${filtered.length} / 64 卦`;
    const grid = document.getElementById('hexagram-grid');

    if (!filtered.length) {
      grid.innerHTML = `<div class="card" style="grid-column:1/-1; text-align:center; color:var(--ink-muted);">找不到符合條件的卦象，請嘗試其他關鍵字或重設篩選。</div>`;
      return;
    }

    grid.innerHTML = filtered.map((h) => `
      <article class="hex-card" data-open-hex="${h.id}" tabindex="0" role="button" aria-label="查閱第${h.id}卦${h.fullName}詳解">
        <div class="hex-card-top">
          <div>
            <div class="hex-card-num">第 ${String(h.id).padStart(2, '0')} 卦・${h.section}</div>
            <div class="hex-card-name">${h.fullName}<span class="hex-card-pinyin">${h.pinyin}</span></div>
          </div>
          <div class="hex-card-symbol">${h.symbol}</div>
        </div>
        <div style="display:flex; align-items:center; justify-content:space-between; gap:0.4rem;">
          <span class="hex-card-meta">${h.palace}（${h.element}）・${h.keyword}</span>
          <span class="fortune-pill ${getFortuneClass(h.fortune)}">${h.fortune}</span>
        </div>
        <p class="hex-card-xiang">${escapeHtml(h.xiangZhuan)}</p>
      </article>
    `).join('');
  }

  // ==================== TAB 3: 八卦速查矩陣與朱熹次序歌 ====================
  function renderMatrixAndPicker() {
    const upperSel = document.getElementById('pick-upper');
    const lowerSel = document.getElementById('pick-lower');

    const optionsHtml = TRIGRAM_ORDER.map((key) => {
      const t = window.TRIGRAMS[key];
      return `<option value="${key}">${t.symbol} ${t.name}（${t.nature}・${t.attribute}）</option>`;
    }).join('');
    upperSel.innerHTML = optionsHtml;
    lowerSel.innerHTML = optionsHtml;

    function updateQuickPreview() {
      const hex = HEX_BY_PAIR.get(`${upperSel.value}_${lowerSel.value}`);
      if (hex) {
        document.getElementById('trigram-quick-preview').textContent = `${hex.symbol} 第 ${hex.id} 卦・${hex.fullName}（${hex.fortune}・${hex.keyword}）`;
      }
    }
    upperSel.addEventListener('change', updateQuickPreview);
    lowerSel.addEventListener('change', updateQuickPreview);
    updateQuickPreview();

    document.getElementById('btn-lookup-trigrams').addEventListener('click', () => {
      const hex = HEX_BY_PAIR.get(`${upperSel.value}_${lowerSel.value}`);
      if (hex) openHexModal(hex.id);
    });

    const table = document.getElementById('matrix-table');
    let thead = '<thead><tr><th>下卦 ＼ 上卦</th>';
    TRIGRAM_ORDER.forEach((uKey) => {
      const u = window.TRIGRAMS[uKey];
      thead += `<th>${u.symbol}<br>${u.name}（${u.nature}）</th>`;
    });
    thead += '</tr></thead>';

    let tbody = '<tbody>';
    TRIGRAM_ORDER.forEach((lKey) => {
      const l = window.TRIGRAMS[lKey];
      tbody += `<tr><th>${l.symbol} ${l.name}（${l.nature}）</th>`;
      TRIGRAM_ORDER.forEach((uKey) => {
        const hex = HEX_BY_PAIR.get(`${uKey}_${lKey}`);
        tbody += `
          <td class="matrix-cell" data-open-hex="${hex.id}" title="第 ${hex.id} 卦 ${hex.fullName}：${hex.keyword}">
            <span class="m-sym">${hex.symbol}</span>
            <span class="m-name">${hex.name}</span>
            <span class="m-id">${hex.id}. ${hex.fullName}</span>
          </td>`;
      });
      tbody += '</tr>';
    });
    tbody += '</tbody>';
    table.innerHTML = thead + tbody;

    const songTokens = [
      ['上經三十卦：', ['乾', '坤', '屯', '蒙', '需', '訟', '師'], '，', ['比', '小畜'], '兮', ['履', '泰', '否'], '；'],
      ['', ['同人', '大有', '謙', '豫', '隨'], '，', ['蠱', '臨', '觀'], '兮', ['噬嗑', '賁'], '；'],
      ['', ['剝', '復', '無妄', '大畜', '頤'], '，', ['大過', '坎', '離'], '三十備。'],
      ['下經三十四卦：', ['咸', '恆', '遯'], '兮及', ['大壯'], '，', ['晉'], '與', ['明夷', '家人', '睽'], '；'],
      ['', ['蹇', '解', '損', '益', '夬', '姤', '萃'], '，', ['升', '困', '井', '革', '鼎', '震'], '繼；'],
      ['', ['艮', '漸', '歸妹', '豐', '旅', '巽'], '，', ['兌', '渙', '節'], '兮', ['中孚'], '至；'],
      ['', ['小過', '既濟'], '兼', ['未濟'], '，是為下經三十四。']
    ];

    const songHtml = songTokens.map((line) => {
      return '<div>' + line.map((part) => {
        if (typeof part === 'string') {
          if (part.endsWith('：')) return `<strong style="color:var(--cinnabar);">${part}</strong>`;
          return part;
        }
        return part.map((gName) => {
          const h = HEX_BY_NAME.get(gName);
          return `<span class="song-link" data-open-hex="${h.id}" title="第 ${h.id} 卦・${h.fullName}">${gName}</span>`;
        }).join('');
      }).join('') + '</div>';
    }).join('');

    document.getElementById('zhuxi-song').innerHTML = songHtml;
  }

  // ==================== 詳解彈出視窗 Modal ====================
  function openHexModal(id) {
    const hex = HEX_BY_ID.get(Number(id));
    if (!hex) return;
    state.currentModalId = hex.id;

    const u = window.TRIGRAMS[hex.upper];
    const l = window.TRIGRAMS[hex.lower];
    const hu = getHuGua(hex);
    const cuo = getCuoGua(hex);
    const zong = getZongGua(hex);

    document.getElementById('modal-symbol').textContent = hex.symbol;
    document.getElementById('modal-title').textContent = `第 ${hex.id} 卦・${hex.fullName}（${hex.pinyin}）`;
    document.getElementById('modal-sub').textContent = `${hex.section}・上${u.name}${u.nature}（${u.symbol}）下${l.name}${l.nature}（${l.symbol}）・${hex.palace}屬${hex.element}`;
    document.getElementById('modal-page-info').textContent = `第 ${hex.id} / 64 卦`;

    const yaosHtml = hex.yaos.map((y) => `
      <div class="yao-item">
        <div class="yao-pos-tag">${y.pos}</div>
        <div>
          <div class="yao-classical">${escapeHtml(y.text)}</div>
          <div class="yao-explain">${escapeHtml(y.explain)}</div>
        </div>
      </div>
    `).join('');

    document.getElementById('modal-body').innerHTML = `
      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.8rem; margin-bottom:1rem;">
        <div style="display:flex; align-items:center; gap:0.65rem; flex-wrap:wrap;">
          <span class="fortune-pill ${getFortuneClass(hex.fortune)}">${hex.fortune}</span>
          <span style="font-family:var(--font-serif); font-weight:700; color:var(--gold); font-size:1.05rem;">核心要旨：${hex.keyword}</span>
        </div>
        <div class="hex-svg-wrap" style="width:96px; margin:0; gap:5px;">
          ${buildHexBarsHtml(hex.bits, false)}
        </div>
      </div>

      <div class="related-row">
        <button type="button" class="related-chip" data-open-hex="${hu.id}">互卦：${hu.symbol} ${hu.fullName}（第${hu.id}卦）</button>
        <button type="button" class="related-chip" data-open-hex="${cuo.id}">錯卦：${cuo.symbol} ${cuo.fullName}（第${cuo.id}卦）</button>
        <button type="button" class="related-chip" data-open-hex="${zong.id}">綜卦：${zong.symbol} ${zong.fullName}（第${zong.id}卦）</button>
      </div>

      <div class="classical-quote">
        <div style="font-size:0.82rem; color:var(--cinnabar); font-family:var(--font-sans);">【卦辭】</div>
        <div>${escapeHtml(hex.guaCi)}</div>
        <div style="font-size:0.82rem; color:var(--gold); font-family:var(--font-sans); margin-top:0.65rem;">【大象傳】</div>
        <div>${escapeHtml(hex.xiangZhuan)}</div>
      </div>

      <h3 class="section-heading" style="font-size:1.08rem; margin-top:1.1rem;">
        <span class="accent-dot"></span>白話詳解
      </h3>
      <p style="font-size:0.94rem; color:var(--ink-secondary); margin-bottom:1rem;">${escapeHtml(hex.summary)}</p>

      <div class="aspects-grid">
        <div class="aspect-card"><h4>🏛️ 事業與前程</h4><p>${escapeHtml(hex.aspects.career)}</p></div>
        <div class="aspect-card"><h4>💰 財運與經商</h4><p>${escapeHtml(hex.aspects.wealth)}</p></div>
        <div class="aspect-card"><h4>💞 感情與人際</h4><p>${escapeHtml(hex.aspects.love)}</p></div>
        <div class="aspect-card"><h4>🧭 決策與建議</h4><p>${escapeHtml(hex.aspects.advice)}</p></div>
      </div>

      <h3 class="section-heading" style="font-size:1.08rem; margin-top:0.5rem;">
        <span class="accent-dot"></span>六爻爻辭與白話解析（由初爻至上爻）
      </h3>
      <div class="yaos-list">
        ${yaosHtml}
        ${hex.extraYao ? `
          <div class="yao-item">
            <div class="yao-pos-tag">${hex.extraYao.pos}</div>
            <div>
              <div class="yao-classical">${escapeHtml(hex.extraYao.text)}</div>
              <div class="yao-explain">${escapeHtml(hex.extraYao.explain)}</div>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    const backdrop = document.getElementById('hex-modal');
    backdrop.classList.add('open');
    backdrop.querySelector('.modal-dialog').scrollTop = 0;
    document.body.style.overflow = 'hidden';
  }

  function closeHexModal() {
    document.getElementById('hex-modal').classList.remove('open');
    document.body.style.overflow = '';
  }

  // ==================== 事件綁定 ====================
  function bindEvents() {
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        document.querySelectorAll('.nav-tab').forEach((t) => {
          const isAct = t === tab;
          t.classList.toggle('active', isAct);
          t.setAttribute('aria-selected', String(isAct));
        });
        document.querySelectorAll('.tab-panel').forEach((p) => {
          p.classList.toggle('active', p.id === `tab-${target}`);
        });
      });
    });

    document.querySelectorAll('.rule-option, .coin-ref-card').forEach((el) => {
      const applyRule = () => {
        state.coinRule = el.dataset.rule;
        renderRuleLegend();
        renderThrowsStack();
      };
      el.addEventListener('click', applyRule);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          applyRule();
        }
      });
    });

    document.getElementById('btn-toss-next').addEventListener('click', tossNextRow);
    document.getElementById('btn-toss-all').addEventListener('click', tossAllSixRows);
    document.getElementById('btn-reset-coins').addEventListener('click', resetCoins);

    document.getElementById('btn-scroll-reading').addEventListener('click', () => {
      document.getElementById('reading-result-container').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    document.getElementById('throws-stack').addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target || state.isAnimating) return;

      const action = target.dataset.action;
      const row = Number(target.dataset.row);

      if (action === 'set-coin') {
        const coin = Number(target.dataset.coin);
        state.throws[row][coin] = target.dataset.val;
        state.lastSavedSignature = null;
        renderThrowsStack();
        if (getNextUnsetRow() === -1) updatePreviewAndReading(true);
      } else if (action === 'cycle-coin') {
        const coin = Number(target.dataset.coin);
        const cur = state.throws[row][coin];
        state.throws[row][coin] = cur === 'H' ? 'T' : 'H';
        state.lastSavedSignature = null;
        renderThrowsStack();
        if (getNextUnsetRow() === -1) updatePreviewAndReading(true);
      } else if (action === 'toss-row') {
        tossSingleRow(row);
      }
    });

    document.getElementById('history-list').addEventListener('click', (e) => {
      const itemEl = e.target.closest('[data-history-index]');
      if (!itemEl) return;
      const idx = Number(itemEl.dataset.historyIndex);
      const items = loadHistory();
      const chosen = items[idx];
      if (!chosen) return;
      state.coinRule = chosen.coinRule || 'traditional';
      state.throws = chosen.throws.map((r) => [...r]);
      const isNoQ = chosen.question.startsWith('未填寫所問之事');
      state.lastSavedSignature = JSON.stringify({
        rule: state.coinRule,
        throws: state.throws,
        q: isNoQ ? '' : chosen.question
      });
      document.getElementById('divination-question').value = isNoQ ? '' : chosen.question;
      renderRuleLegend();
      renderThrowsStack();
      document.getElementById('reading-result-container').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    document.getElementById('btn-clear-history').addEventListener('click', () => {
      try {
        localStorage.removeItem(HISTORY_KEY);
      } catch {
        // ignore
      }
      renderHistoryList();
    });

    ['search-input', 'filter-section', 'filter-palace', 'filter-fortune'].forEach((id) => {
      document.getElementById(id).addEventListener('input', renderEncyclopedia);
      document.getElementById(id).addEventListener('change', renderEncyclopedia);
    });

    document.body.addEventListener('click', (e) => {
      const opener = e.target.closest('[data-open-hex]');
      if (opener) openHexModal(opener.dataset.openHex);
    });

    document.body.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const opener = document.activeElement && document.activeElement.closest('[data-open-hex]');
        if (opener) openHexModal(opener.dataset.openHex);
      }
    });

    document.getElementById('modal-close').addEventListener('click', closeHexModal);
    document.getElementById('hex-modal').addEventListener('click', (e) => {
      if (e.target.id === 'hex-modal') closeHexModal();
    });
    document.getElementById('modal-prev').addEventListener('click', () => {
      openHexModal(state.currentModalId <= 1 ? 64 : state.currentModalId - 1);
    });
    document.getElementById('modal-next').addEventListener('click', () => {
      openHexModal(state.currentModalId >= 64 ? 1 : state.currentModalId + 1);
    });
    document.addEventListener('keydown', (e) => {
      const isOpen = document.getElementById('hex-modal').classList.contains('open');
      if (!isOpen) return;
      if (e.key === 'Escape') closeHexModal();
      if (e.key === 'ArrowLeft') document.getElementById('modal-prev').click();
      if (e.key === 'ArrowRight') document.getElementById('modal-next').click();
    });
  }

  function init() {
    renderRuleLegend();
    renderThrowsStack();
    renderHistoryList();
    renderEncyclopedia();
    renderMatrixAndPicker();
    bindEvents();
  }

  init();
})();
