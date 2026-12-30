'use strict';

function createDiagrams(main, esc) {
  const route = id => '#/finals/diagrams?id=' + id;
  const hex = value => value.toString(16).toUpperCase().padStart(2, '0') + 'H';
  const bin = (value, width = 8) => value.toString(2).padStart(width, '0');
  const bit = (value, n) => (value >> n) & 1;
  let items, active, value, focusBit;

  function links(filter) {
    return items.filter(filter).map(d =>
      `<a class="btn btn--outline btn--small" href="${route(d.id)}">${esc(d.id)} 图解</a>`).join('');
  }

  function search(add) {
    for (const d of items) {
      const fields = d.bits || d.signals || [];
      add({ type: 'finals', title: d.id + ' · ' + d.title, context: '交互图解 · 第 ' + d.chapter + ' 章',
        text: [fields.flat().join(' '), d.note, d.address ? hex(d.address) : ''].join(' '),
        route: route(d.id), weight: 18 });
    }
  }

  function render(id) {
    active = items.find(d => d.id === id) || items[0];
    const d = active;
    focusBit = 7;
    value = d.presets?.[0][0] ?? 0;
    const nav = items.map(item =>
      `<a href="${route(item.id)}" ${item === d ? 'aria-current="page"' : ''}>${item.id}</a>`).join('');
    const address = d.address ? `<span class="diagram-address">字节地址 ${hex(d.address)}</span>` : '';
    const content = d.id === 'LED' ? ledView(d) : d.id === 'I2C' ? signalView(d) : bitView(d);
    return `<section class="diagram final-panel">
      <nav class="diagram-nav" aria-label="选择图解">${nav}</nav>
      <div class="final-title"><h1>${d.id === 'I2C' ? '' : d.id + ' · '}${esc(d.title)}</h1>${address}</div>
      ${content}
      <div class="diagram-foot">
        <a href="#/chapter/${d.chapter}?slide=${d.page}">第 ${d.chapter} 章 · 课件第 ${d.page} 页 ↗</a>
        <a href="#/finals/topic?id=${d.topic}">回看考点 ↗</a>
      </div>
    </section>`;
  }

  function bitView(d) {
    const pins = d.id === 'P3';
    const intro = pins
      ? '按 40 脚双列直插封装标号。点选引脚查看第二功能，带横线的信号低电平有效。'
      : d.id === 'TMOD' ? '高四位控制 T1，低四位控制 T0。TMOD 只能按字节访问。'
      : '点击各位查看功能并切换 0 / 1。图中保留位固定为 0。';
    const cells = d.bits.map(([name, label], index) => {
      const n = 7 - index;
      const address = pins ? '第 ' + (10 + n) + ' 脚' : d.id === 'TMOD' ? (n >= 4 ? 'T1' : 'T0') : hex(d.address + n);
      const symbol = pins && ['RD', 'WR', 'INT1', 'INT0'].includes(name) ? `<span class="overline">${name}</span>` : esc(name);
      return `<button type="button" data-bit="${n}" class="bit-cell${name === '—' ? ' reserved' : ''}"
        aria-pressed="${pins ? n === focusBit : Boolean(bit(value, n))}">
        <span class="bit-number">${pins ? 'P3.' + n : 'D' + n}</span>
        <strong>${symbol}</strong><span class="bit-label">${esc(label)}</span>
        <span class="bit-addr">${address}</span>
        ${pins ? '' : `<b class="bit-value">${bit(value, n)}</b>`}
      </button>`;
    }).join('');
    return `<p class="diagram-intro">${intro}</p>
      <div class="bit-grid">${cells}</div>
      <div class="bit-detail" aria-live="polite">${detail(d)}</div>
      ${pins ? '' : `<div class="diagram-readout" aria-live="polite">${readout(d)}</div>
        <div class="diagram-controls">${d.presets.map(([v, label]) =>
          `<button type="button" data-preset-byte="${v}">${hex(v)} · ${esc(label)}</button>`).join('')}</div>`}
      ${d.id === 'PSW' ? pswDemo() : ''}`;
  }

  function detail(d) {
    const [name, label, text] = d.bits[7 - focusBit];
    const heading = d.id === 'P3' ? 'P3.' + focusBit : d.id + '.' + focusBit;
    return `<strong>${heading} · ${name === '—' ? '' : esc(name) + ' · '}${esc(label)}</strong><span>${esc(text)}</span>`;
  }

  function decode(id) {
    if (id === 'PSW') {
      const group = (value >> 3) & 3;
      return `RS1 RS0 = ${bin(group, 2)} → 第 ${group} 组 · R0～R7 对应 ${hex(group * 8)}～${hex(group * 8 + 7)}`;
    }
    if (id === 'TMOD') {
      return [1, 0].map(n => {
        const field = (value >> (n * 4)) & 15;
        const mode = field & 3;
        const kind = bit(field, 2) ? '外部计数' : '内部定时';
        const gate = bit(field, 3) ? 'TR' + n + ' 与 INT' + n + ' 均为 1' : 'TR' + n + '=1';
        if (n === 1 && mode === 3) return 'T1 · 方式 3，停止计数';
        if (n === 0 && mode === 3) return 'T0 · 方式 3，TL0 与 TH0 分开计数，TH0 借用 TR1 / TF1';
        return `T${n} · 方式 ${mode} · ${kind} · 运行条件 ${gate}`;
      }).join('。');
    }
    if (id === 'TCON') {
      const trigger = n => bit(value, n) ? '下降沿' : '低电平';
      return `TR1=${bit(value, 6)}，TR0=${bit(value, 4)} · INT1 ${trigger(2)}，INT0 ${trigger(0)}`;
    }
    if (id === 'IE' || id === 'IP') {
      const sources = ['INT0', 'T0', 'INT1', 'T1', '串口'].filter((_, i) => bit(value, i));
      if (id === 'IE' && !bit(value, 7)) return 'EA=0，总开关关闭，全部中断被屏蔽。';
      if (id === 'IE') return sources.length ? '已允许 ' + sources.join('、') : 'EA=1，尚未开启分开关。';
      return sources.length ? '高优先级 ' + sources.join('、') + '，其余为低优先级。' : '全部为低优先级。';
    }
    const mode = value >> 6;
    const frame = ['同步移位 · 8 位', '异步 · 10 位帧', '异步 · 11 位帧', '异步 · 11 位帧'][mode];
    return `方式 ${mode} · ${frame} · ${bit(value, 4) ? '允许接收' : '禁止接收'}${mode === 0 && bit(value, 5) ? ' · 方式 0 应清 SM2' : ''}`;
  }

  function readout(d) {
    return `<div><b>${hex(value)}</b><code>${bin(value).slice(0, 4)} ${bin(value).slice(4)} B</code></div>
      <span>${esc(decode(d.id))}</span>`;
  }

  function updateBits() {
    const view = main.querySelector('.diagram');
    for (const cell of view.querySelectorAll('[data-bit]')) {
      const n = Number(cell.dataset.bit);
      const on = active.id === 'P3' ? n === focusBit : bit(value, n);
      cell.setAttribute('aria-pressed', Boolean(on));
      cell.classList.toggle('selected', n === focusBit);
      if (active.id !== 'P3') cell.querySelector('b').textContent = on;
    }
    view.querySelector('.bit-detail').innerHTML = detail(active);
    if (active.id !== 'P3') view.querySelector('.diagram-readout').innerHTML = readout(active);
  }

  function pswDemo() {
    return `<section class="psw-demo">
      <div class="final-title"><h2>用 ADD 看标志位变化</h2><small>8 位加法 · 结果写回 A</small></div>
      <div class="diagram-controls">
        ${[[127, 1], [255, 1], [15, 1], [128, 128]].map(([a, b]) =>
          `<button type="button" data-add="${a},${b}">${hex(a)} + ${hex(b)}</button>`).join('')}
      </div>
      <div class="psw-result" aria-live="polite">选择一组加数，观察上方 CY、AC、OV 和 P 的变化。</div>
    </section>`;
  }

  function add(a, b) {
    const sum = a + b;
    const result = sum & 255;
    const signed = n => n < 128 ? n : n - 256;
    const signedSum = signed(a) + signed(b);
    const ones = bin(result).split('1').length - 1;
    const carry = sum > 255;
    const auxiliary = (a & 15) + (b & 15) > 15;
    const overflow = signedSum < -128 || signedSum > 127;
    value = (value & 0x38) | (carry << 7) | (auxiliary << 6) | (overflow << 2) | (ones % 2);
    focusBit = overflow ? 2 : 7;
    updateBits();
    main.querySelector('.psw-result').innerHTML = `
      <div class="psw-sum"><b>${hex(a)} + ${hex(b)} → A = ${hex(result)}</b><code>${bin(result)} B</code></div>
      <div class="psw-flags">
        <span><b>CY = ${Number(carry)}</b>无符号和为 ${sum}${carry ? '，超出 255' : '，未超出 255'}</span>
        <span><b>AC = ${Number(auxiliary)}</b>低四位相加得 ${(a & 15) + (b & 15)}${auxiliary ? '，向 D4 进位' : '，无进位'}</span>
        <span><b>OV = ${Number(overflow)}</b>有符号和为 ${signedSum}${overflow ? '，超出范围' : '，在范围内'}</span>
        <span><b>P = ${ones % 2}</b>A 中有 ${ones} 个 1</span>
      </div>`;
  }

  function ledView(d) {
    const segments = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];
    return `<p class="diagram-intro">${esc(d.note)}</p>
      <div class="led-layout">
        <div class="led-display" role="img" aria-label="数码管">
          ${segments.map(s => `<span class="seg seg-${s}">${s}</span>`).join('')}
        </div>
        <div class="led-steps">
          <div class="diagram-controls">${Array.from({ length: 10 }, (_, n) =>
            `<button type="button" data-digit="${n}" aria-pressed="${n === 2}">${n}</button>`).join('')}</div>
          <div class="diagram-controls">
            <label><input type="checkbox" data-dot checked> 小数点 dp</label>
            <label><input type="checkbox" data-anode> 共阳极（取消勾选为共阴极）</label>
          </div>
          <div class="led-bits">${segments.reverse().map((s, i) => `<div>D${7 - i}<b>${s}</b><span></span></div>`).join('')}</div>
          <div class="diagram-readout" aria-live="polite"></div>
        </div>
      </div>`;
  }

  function updateLed() {
    const view = main.querySelector('.diagram');
    const digit = Number(view.querySelector('[data-digit][aria-pressed="true"]').dataset.digit);
    const dot = view.querySelector('[data-dot]').checked;
    const anode = view.querySelector('[data-anode]').checked;
    const lit = [0x3f, 6, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 7, 0x7f, 0x6f][digit] | (dot ? 128 : 0);
    const code = anode ? lit ^ 255 : lit;
    const names = [];
    view.querySelectorAll('.seg').forEach((seg, n) => {
      seg.classList.toggle('lit', bit(lit, n));
      if (bit(lit, n)) names.push(seg.textContent);
    });
    view.querySelector('.led-display').setAttribute('aria-label', '显示 ' + digit + (dot ? '，带小数点' : ''));
    view.querySelectorAll('.led-bits div').forEach((cell, i) => {
      cell.classList.toggle('lit', bit(lit, 7 - i));
      cell.querySelector('span').textContent = bit(code, 7 - i);
    });
    view.querySelector('.diagram-readout').innerHTML = `<div><b>${hex(code)}</b><code>${bin(code)} B</code></div>
      <span>${anode ? '共阳极' : '共阴极'} · 点亮 ${names.join('、')}${anode ? ' · 共阴段码逐位取反' : ''}</span>`;
  }

  function signalView(d) {
    return `<p class="diagram-intro">选择一个信号，观察 SCL 高电平期间 SDA 的变化。每个字节传完后，第 9 个时钟用于应答。</p>
      <div class="diagram-controls">${d.signals.map(([name], i) =>
        `<button type="button" data-signal="${i}" aria-pressed="${i === 0}">${esc(name)}</button>`).join('')}</div>
      <div class="signal-panel" aria-live="polite">${wave(d, 0)}</div>`;
  }

  function wave(d, index) {
    const [name, explanation] = d.signals[index];
    const clock = index < 2 ? '111111100' : '001111100';
    const data = ['111100000', '000011111', '100000001', '111111111'][index];
    const row = (label, bits) => `<div class="signal-row"><b>${label}</b>
      ${[...bits].map((level, i) => `<span class="level-${level}${i && level !== bits[i - 1] ? ' edge' : ''}"></span>`).join('')}</div>`;
    return `<div class="signal-label">${index < 2 ? 'SCL 高电平期间' : '第 9 个时钟'}</div>
      <div class="signal-chart" role="img" aria-label="${esc(explanation)}">
        ${row('SCL', clock)}${row('SDA', data)}
      </div>
      <div class="bit-detail"><b>${esc(name)}</b><span>${esc(explanation)}</span></div>`;
  }

  main.addEventListener('click', event => {
    const btn = event.target.closest('.diagram button');
    if (!btn) return;
    const { bit: number, presetByte, add: terms, digit, signal } = btn.dataset;
    if (number !== undefined) {
      focusBit = Number(number);
      if (active.id !== 'P3' && !btn.classList.contains('reserved')) value ^= 1 << focusBit;
      updateBits();
    } else if (presetByte !== undefined) {
      value = Number(presetByte);
      focusBit = value ? Math.floor(Math.log2(value)) : 7;
      updateBits();
    } else if (terms) {
      add(...terms.split(',').map(Number));
      return;
    } else if (digit !== undefined || signal !== undefined) {
      for (const el of btn.parentElement.querySelectorAll('button')) el.setAttribute('aria-pressed', el === btn);
      if (digit !== undefined) updateLed();
      else main.querySelector('.signal-panel').innerHTML = wave(active, Number(signal));
    }
    const result = main.querySelector('.psw-result');
    if (result) result.textContent = '选择一组加数，观察上方 CY、AC、OV 和 P 的变化。';
  });
  main.addEventListener('change', event => {
    if (event.target.matches('[data-dot],[data-anode]')) updateLed();
  });

  return {
    open: data => { items = data || []; },
    close: () => { items = active = null; },
    render, search, links,
    afterRender: () => { if (active.id === 'LED') updateLed(); },
  };
}
