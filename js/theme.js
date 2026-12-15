try { var t = localStorage.getItem('dima-theme'); document.documentElement.dataset.theme = (t === 'night') ? 'night' : 'day'; } catch (e) {}
