try { var t = localStorage.getItem('dima-theme'); document.documentElement.dataset.theme = (t === 'night') ? 'night' : 'day'; } catch (e) {}
// liquid-glass refraction: only Chromium renders SVG filters inside backdrop-filter; everyone else keeps the frosted fallback
try {
  var b = navigator.userAgentData && navigator.userAgentData.brands || [];
  var chromium = b.some(function (x) { return /Chromium/.test(x.brand); });
  if (chromium && !matchMedia('(prefers-reduced-transparency: reduce)').matches) document.documentElement.classList.add('lg-refract');
} catch (e) {}
