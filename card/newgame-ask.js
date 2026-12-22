/* Online card games: a new game asked for in the middle of a game needs the other player's consent.
   var ask = NewGameAsk({ link: fn -> the open link or null, gid: fn -> id of the current game, live: fn -> a game is in progress, start: fn (the host deals) });
   ask.request()    New game was chosen: true = handled here (a game is in progress online), false = start as usual
   ask.message(d)   true = the message was one of ours
   ask.reset()      a new game began, the game ended or the connection is gone
   The banner does not block the table: the game goes on until the other player accepts.                                  */
(function (root) {
  'use strict';
  var KO = /^ko/i.test(root.navigator.language || 'ko');
  var TX = KO ? { wait: '새 게임을 요청했습니다. 상대의 답을 기다리는 중...', ask: '상대가 새 게임을 원합니다.', yes: '수락', no: '거절', refused: '상대가 새 게임을 거절했습니다.' }
    : { wait: 'New game requested. Waiting for the opponent...', ask: 'The opponent wants a new game.', yes: 'Accept', no: 'Refuse', refused: 'The opponent refused a new game.' };
  root.NewGameAsk = function (g) {
    var box = null, state = '', timer = 0;     /* state: '' | 'sent' (I asked) | 'got' (the opponent asked) */
    function hide() { root.clearTimeout(timer); if (box) { box.remove(); box = null; } state = ''; }
    function show(text, buttons) {
      hide();
      box = root.document.createElement('div'); box.id = 'ngask';
      box.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:50;width:max-content;max-width:94vw;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;padding:8px 12px;border:2px solid #ffd54a;border-radius:10px;background:#1b2b25;color:#fff;font-weight:700;box-shadow:0 6px 20px #000a';
      box.appendChild(root.document.createElement('span')).textContent = text;
      (buttons || []).forEach(function (b) { var e = box.appendChild(root.document.createElement('button')); e.textContent = TX[b[0]]; e.dataset.a = b[0]; e.onclick = b[1]; });
      root.document.body.appendChild(box);
    }
    function send(a) { var l = g.link(); if (l) l.send({ t: 'ng', a: a, gid: g.gid() }); }
    function agree() {      /* both want it: the host deals */
      hide(); var l = g.link(); if (!l) return;
      if (l.isHost) g.start(); else send('yes');
    }
    return {
      reset: hide,
      request: function () {
        if (!g.link() || !g.live()) return false;
        if (state === 'got') agree(); else if (state !== 'sent') { show(TX.wait); state = 'sent'; send('ask'); }
        return true;
      },
      message: function (d) {
        if (d.t !== 'ng') return false;
        if (!g.live() || d.gid !== g.gid()) return true;      /* about a game that is already over */
        if (d.a === 'ask') {
          if (state === 'sent') agree();
          else { show(TX.ask, [['yes', agree], ['no', function () { hide(); send('no'); }]]); state = 'got'; }
        } else if (state === 'sent') {
          if (d.a === 'yes') agree();
          else if (d.a === 'no') { show(TX.refused); timer = root.setTimeout(hide, 2500); }
        }
        return true;
      }
    };
  };
})(window);
