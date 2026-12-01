// Injected into the studio page by review.visual.ts: finds every control in a panel and operates it the
// way a user would (React-compatible events). Returns a label + what was done.
(() => {
  const setValue = (el, proto, v) => {
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  window.__sweep = {
    list(sel) {
      const root = document.querySelector(sel);
      if (!root) return [];
      return [...root.querySelectorAll('input[type=range], select, [role=switch], [role=radio], button[aria-pressed], textarea, input[type=color]')]
        .filter((e) => e.offsetParent !== null);
    },
    label(e) {
      let t = '';
      if (e.type === 'range' || e.tagName === 'SELECT' || e.type === 'color') {
        const l = e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`);
        t = l ? l.innerText : e.getAttribute('aria-label') || '';
      } else if (e.getAttribute('role') === 'radio') {
        const g = e.closest('[role=radiogroup]');
        t = `${(g && (g.getAttribute('aria-label') || '')) || ''} → ${e.innerText || e.getAttribute('title') || '(icon)'}`;
      } else if (e.getAttribute('role') === 'switch') t = e.closest('label')?.innerText.split('\n')[0] || 'switch';
      else t = (e.innerText || e.getAttribute('aria-label') || e.tagName).split('\n')[0];
      return t.trim().slice(0, 70);
    },
    act(sel, i) {
      const e = this.list(sel)[i];
      if (!e) return { label: '?', how: 'gone' };
      const label = this.label(e);
      if (e.closest('[aria-disabled=true]')) return { label, how: 'skip-disabled' };
      if (e.type === 'range') {
        const min = +e.min, max = +e.max, cur = +e.value, step = +e.step || 1;
        let v = min + (max - min) * 0.7;
        if (Math.abs(v - cur) < (max - min) * 0.1) v = min + (max - min) * 0.3;
        v = Math.round(v / step) * step;
        setValue(e, HTMLInputElement.prototype, String(v));
        return { label, how: `range ${cur}→${v}` };
      }
      if (e.tagName === 'SELECT') {
        const opts = [...e.options].map((o) => o.value).filter((v) => v !== e.value);
        if (!opts.length) return { label, how: 'skip-single' };
        setValue(e, HTMLSelectElement.prototype, opts[opts.length > 1 ? 1 : 0]);
        return { label, how: 'select' };
      }
      if (e.type === 'color') {
        setValue(e, HTMLInputElement.prototype, e.value.toLowerCase() === '#3a6df0' ? '#2fb36b' : '#3a6df0');
        return { label, how: 'color' };
      }
      if (e.tagName === 'TEXTAREA') { setValue(e, HTMLTextAreaElement.prototype, `${e.value} 2`); return { label, how: 'text' }; }
      if (e.getAttribute('role') === 'radio' && e.getAttribute('aria-checked') === 'true') return { label, how: 'skip-current' };
      if (e.getAttribute('aria-pressed') === 'true') return { label, how: 'skip-current' };
      e.click();
      return { label, how: 'click' };
    },
  };
})();
