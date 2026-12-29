// 시작: 여러 코어로 합성하려면 브라우저가 이 페이지를 따로 떼어 놓아야 한다. 서비스 워커가 그 허가를 붙여 준다
(async () => {
  const v = document.currentScript.src.split('?')[1] ?? '', sw = navigator.serviceWorker, add = n => new Promise((ok, no) => { const s = document.createElement('script'); s.src = n + '?' + v; s.onload = ok; s.onerror = no; document.body.append(s); });
  let tried = false; try { tried = sessionStorage.getItem('apart') === '1'; } catch { /* 저장소를 못 쓰는 창 */ }
  if (sw) try {
    await sw.register('sw.js');
    if (!self.crossOriginIsolated && !tried) {
      if (!sw.controller) await Promise.race([new Promise(r => sw.addEventListener('controllerchange', r, { once: true })), new Promise(r => setTimeout(r, 4000))]);
      sessionStorage.setItem('apart', '1'); if (sw.controller) return location.reload();
    }
  } catch { /* 서비스 워커가 없어도 느리게는 동작한다 */ }
  try { if (self.crossOriginIsolated) sessionStorage.removeItem('apart'); } catch { /* 위와 같음 */ }
  await add('native.js'); await add('app.js'); await add('lab.js');
})().catch(() => { document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;inset:40% 0 auto;text-align:center">GOACALOID를 불러오지 못했습니다. 인터넷 연결을 확인하고 새로 고쳐 주세요.</p>'); });
