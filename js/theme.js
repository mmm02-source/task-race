try { var t = localStorage.getItem('dima-theme'); if (t === 'day' || t === 'night') document.documentElement.dataset.theme = t; } catch (e) {}
