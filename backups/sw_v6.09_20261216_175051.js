// Life Business Planner 2026 — Service Worker

// ── OFFLINE app shell ────────────────────────────────────────────────────
// Precachea el HTML + React (CDN) + iconos para que la app ABRA sin conexión.
// La data ya es local (localStorage/IDB); esto faltaba: cachear el shell mismo.
var SHELL_CACHE = 'lbp-shell-v1';
var _CDN_ASSETS = [
  'https://cdnjs.cloudflare.com/ajax/libs/react/18.2.0/umd/react.production.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.2.0/umd/react-dom.production.min.js'
];
var SHELL_URLS = ['LifeBusinessPlanner2026.html', 'icon-192.png', 'icon-512.png'].concat(_CDN_ASSETS);

self.addEventListener('install', function(e) {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL_CACHE).then(function(cache) {
    // best-effort por URL: si una falla (p.ej. sin red al instalar), no rompe el resto
    return Promise.all(SHELL_URLS.map(function(u) { return cache.add(u).catch(function(){}); }));
  }));
});

self.addEventListener('activate', function(e) {
  e.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(function(keys) {
      return Promise.all(keys.map(function(k) {
        if (k.indexOf('lbp-shell-') === 0 && k !== SHELL_CACHE) return caches.delete(k);
      }));
    })
  ]));
});

self.addEventListener('fetch', function(e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (_) { return; }

  // (1) Navegación / documento HTML → RED PRIMERO, copia guardada como respaldo.
  //     Antes era stale-while-revalidate: servía la copia al instante y refrescaba
  //     por detrás, así que la PRIMERA carga después de un despliegue daba la
  //     versión ANTERIOR y hacía falta cargar dos veces. Medido el 24-nov-2026
  //     contra el sitio publicado: devolvió la v5.69 teniendo la v5.79 en el
  //     servidor. No era cosmético: las alarmas se re-registraron con código viejo
  //     y quedaron sin destino, y nadie podía saberlo mirando la app.
  //     El tope de 4 s existe porque la Mac vive en el wifi del mall: sin él, una
  //     red lenta dejaría la app en blanco esperando. Offline sigue abriendo — es
  //     justo el caso en que se usa la copia.
  if (req.mode === 'navigate' || (url.origin === self.location.origin && url.pathname.indexOf('.html') !== -1)) {
    e.respondWith(caches.open(SHELL_CACHE).then(function(cache) {
      var guardada = function() {
        return cache.match(req).then(function(hit) {
          return hit || cache.match('LifeBusinessPlanner2026.html');
        });
      };
      // Un 503 NO se guarda: pisaría la copia buena con una página de error.
      // `cache: 'no-cache'` = revalidar SIEMPRE contra el servidor (un 304 si no
      // cambio, que es barato). GitHub Pages manda max-age=600: sin esto, ir a
      // la red primero no alcanza porque el navegador puede servir una copia de
      // hasta 10 minutos. Medido el 24-nov: la app seguia en la v5.82 con la
      // v5.83 ya publicada.
      // Se pide por URL y no con `req`: construir un Request a partir de uno de
      // navegacion tira "Cannot construct a Request with a Request whose mode is
      // navigate" en varios navegadores.
      var red = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(function(resp) {
        if (resp && resp.ok) cache.put('LifeBusinessPlanner2026.html', resp.clone());
        return resp;
      });
      var tope = new Promise(function(res) { setTimeout(function() { res(null); }, 4000); });
      return Promise.race([red.catch(function() { return null; }), tope]).then(function(resp) {
        if (resp) return resp;
        // La red falló o tardó demasiado: la copia, y si no hay, lo que diga la red.
        return guardada().then(function(c) { return c || red; });
      });
    }));
    return;
  }

  // (2) React (CDN) + iconos → cache-first (versionados/estáticos; funcionan offline).
  var isCdn = _CDN_ASSETS.indexOf(url.href) !== -1;
  var isIcon = url.origin === self.location.origin && url.pathname.indexOf('.png') !== -1;
  if (isCdn || isIcon) {
    e.respondWith(caches.match(req).then(function(cached) {
      return cached || fetch(req).then(function(resp) {
        if (resp) { var clone = resp.clone(); caches.open(SHELL_CACHE).then(function(cache) { cache.put(req, clone); }); }
        return resp;
      });
    }));
    return;
  }
  // (3) Resto (worker API, DolarAPI, Google, etc.) → red directa (passthrough).
});

var _timers = {};

// ── Config stored from KEEPALIVE so pushsubscriptionchange can re-register ──
var _swWorkerUrl = null;
var _swSyncKey = null;
var _swVapidKey = 'BApPK_6j13xSMZOEpBPK2lUtfH02sSarLJ8469bpbULrUYe4u4mMnNTG8QNUl2FajsOZo_D2CohQ98j1HzArmD0';

function urlB64ToUint8Array(b64) {
  var pad = '='.repeat((4 - b64.length % 4) % 4);
  var raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  var arr = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

function showAlarm(title, body, tag, vibration, ir, reemplaza) {
  var vPattern = vibration === 'verylong'
    ? [1200, 300, 1200, 300, 1500]
    : [600, 150, 600, 150, 1000];
  return self.registration.showNotification('🔔 ' + title, {
    body: body,
    tag: tag || 'lbp_alarm',
    // Con la misma etiqueta Android REEMPLAZA la notificacion anterior, pero en
    // silencio: sin renotify el aviso de la tarde pisaria al de la manana sin
    // sonar y Pepe no se enteraria. Peor que el problema que vino a arreglar.
    renotify: !!reemplaza,
    requireInteraction: true,
    vibrate: vPattern,
    silent: false,
    // `ir` = {ruta, refId}: a donde lleva el click. Sin esto la notificacion
    // solo abria la app y el usuario tenia que buscar el item a mano.
    data: { tag: tag, vibration: vibration, ir: ir || null },
    // Adding actions signals to Android that this is interactive/important,
    // which increases the chance of a heads-up (banner) notification
    actions: [
      { action: 'open', title: '▶ Open App' },
      { action: 'dismiss', title: '✓ Dismiss' }
    ]
  }).catch(function() {});
}

// ── Web Push: fired by Cloudflare even when Chrome is fully closed ──
self.addEventListener('push', function(e) {
  var data = {};
  try { data = e.data ? e.data.json() : {}; } catch(_) {}
  var alarmId = data.alarmId || String(Date.now());
  // Cancel SW-side timer for this alarm — cloud push already handled it
  if (_timers[alarmId]) { clearTimeout(_timers[alarmId]); delete _timers[alarmId]; }
  // La etiqueta decide que se apila y que se reemplaza. Si el worker manda una
  // (los avisos del asistente), todos los de esa familia comparten tarjeta y el
  // nuevo pisa al viejo. Si no, se usa el alarmId, que es unico por alarma: cada
  // una es su propia cosa y apilarlas es lo correcto.
  var agrupa = !!data.tag;
  var tag = agrupa ? ('lbp_' + data.tag) : ('lbp_' + alarmId);
  var firedUrl = new Request('https://lbp.local/fired/' + encodeURIComponent(alarmId));
  // Check if page-side check() already showed this alarm. If so, skip the OS notification
  // to prevent the duplicate buzz (check() fires first, then cloud push arrives ~30s later).
  e.waitUntil(
    caches.open('lbp-fired-v1').then(function(cache) {
      return cache.match(firedUrl).then(function(hit) {
        var broadcast = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(cs) {
          cs.forEach(function(c) { c.postMessage({ type: 'ALARM_FIRED', alarmId: alarmId }); });
        });
        // La marca es un guardia de CARRERA, no un candado para siempre: check()
        // muestra el aviso desde la pagina y el push de la nube llega ~30 s
        // despues. Sin caducidad, el asistente --que reusa el mismo alarmId
        // `asis_<fecha>_<pasada>` toda la pasada-- queda MUDO despues del
        // primero, mientras el worker registra "enviado, 0 fallos". Medido el
        // 14-dic-2026: 4 envios aceptados, 0 notificaciones en el celular.
        // Ante una marca ilegible el aviso SALE: callarlo de mas es peor que
        // sonar de mas.
        return (hit ? hit.text() : Promise.resolve('')).then(function(cuando) {
          var _ms = Number(cuando);
          if (cuando && (Date.now() - _ms) < 10 * 60000) {
            // La pagina acaba de mostrarlo — avisar a los clientes y nada mas
            return broadcast;
          }
          return broadcast
            .then(function() { return cache.put(firedUrl, new Response(String(Date.now()))); })
            .then(function() { return showAlarm(data.title || 'Reminder', data.body || '', tag, data.vibration || 'long', data.ir, agrupa); });
        });
      });
    }).catch(function() {
      // Cache unavailable — fall back to always showing
      return showAlarm(data.title || 'Reminder', data.body || '', tag, data.vibration || 'long', data.ir, agrupa);
    })
  );
});

// ── Periodic Background Sync: backup alarm check when FCM is blocked by Samsung ──
// Fires periodically even when app is closed. Chrome allows it for installed PWAs
// with high engagement. Reads config from Cache, fetches due alarms from Cloudflare KV.
self.addEventListener('periodicsync', function(event) {
  if (event.tag !== 'lbp-alarm-check') return;
  event.waitUntil(
    caches.open('lbp-config-v1').then(function(cache) {
      return cache.match('https://lbp.local/config');
    }).then(function(resp) {
      return resp ? resp.json() : null;
    }).then(function(cfg) {
      if (!cfg || !cfg.workerUrl || !cfg.syncKey) return;
      return fetch(cfg.workerUrl + '/list-alarms?key=' + encodeURIComponent(cfg.syncKey))
        .then(function(r) { return r.json(); })
        .then(function(result) {
          var alarms = result.alarms || [];
          var now = Date.now();
          // Ventana de 15 minutos. Eran 4 HORAS: como la nube deja en la lista toda
          // alarma que no alcanzo a disparar, esta repesca las sacaba horas despues,
          // a cualquier hora suelta (16-oct-2026: un aviso de las 10:00 salio 10:17).
          // Un recordatorio de hace 3 horas no recuerda nada, solo molesta.
          var due = alarms.filter(function(a) {
            return a.triggerAt <= now && (now - a.triggerAt) < 15 * 60000;
          });
          if (!due.length) return;
          return caches.open('lbp-fired-v1').then(function(firedCache) {
            return firedCache.keys().then(function(keys) {
              var firedIds = keys.map(function(k) {
                var parts = k.url.split('/fired/');
                return parts[1] ? decodeURIComponent(parts[1]) : '';
              });
              // Las alarmas del KV traen alarmId, NO id: esto deduplicaba contra
              // undefined, o sea contra nada util.
              var toFire = due.filter(function(a) {
                return a.alarmId && firedIds.indexOf(a.alarmId) === -1;
              });
              return Promise.all(toFire.map(function(a) {
                return firedCache.put(
                  new Request('https://lbp.local/fired/' + encodeURIComponent(a.alarmId)),
                  new Response(String(now))
                ).then(function() {
                  return showAlarm(
                    a.title || 'Recordatorio',
                    a.body || '',
                    // Misma etiqueta que el push y que el aviso local: Android funde
                    // las copias en una fila en vez de apilar una por cada camino.
                    'lbp_' + a.alarmId,
                    a.vibration || 'long'
                  );
                });
              }));
            });
          });
        });
    }).catch(function() {})
  );
});

// ── pushsubscriptionchange: Android/FCM invalidated the token ──────────────
// Re-subscribe automatically and update Cloudflare KV.
// This fires even when the app is fully closed.
self.addEventListener('pushsubscriptionchange', function(e) {
  e.waitUntil(
    self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlB64ToUint8Array(_swVapidKey)
    }).then(function(newSub) {
      var tasks = [];
      // POST new subscription to Cloudflare KV directly from SW
      if (_swWorkerUrl && _swSyncKey) {
        tasks.push(
          fetch(_swWorkerUrl + '/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ syncKey: _swSyncKey, subscription: newSub.toJSON() })
          }).catch(function() {})
        );
      }
      // Notify open app windows so they can also update their local state
      tasks.push(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(cs) {
          cs.forEach(function(c) { c.postMessage({ type: 'PUSH_SUB_CHANGED' }); });
        })
      );
      return Promise.all(tasks);
    }).catch(function() {
      // Re-subscribe failed — at least notify open clients so they can retry
      return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(cs) {
        cs.forEach(function(c) { c.postMessage({ type: 'PUSH_SUB_CHANGED' }); });
      });
    })
  );
});

// ── SW-side setTimeout alarms (backup for when app is open) ────
function scheduleOne(alarmId, triggerAt, title, body, vibration, ir) {
  if (_timers[alarmId]) clearTimeout(_timers[alarmId]);
  var delay = triggerAt - Date.now();
  if (delay <= 0) {
    showAlarm(title, body, 'lbp_' + alarmId, vibration, ir);
  } else if (delay < 86400000) {
    _timers[alarmId] = setTimeout(function() {
      showAlarm(title, body, 'lbp_' + alarmId, vibration, ir);
      delete _timers[alarmId];
    }, delay);
  }
}

self.addEventListener('message', function(e) {
  var d = e.data || {};

  // ── Page asks SW to show a notification (reliable from background) ──
  if (d.type === 'SHOW_NOTIFICATION') {
    e.waitUntil(showAlarm(d.title, d.body, d.tag, d.vibration, d.ir));
    return;
  }

  if (d.type === 'KEEPALIVE') {
    e.waitUntil(new Promise(function(r) { setTimeout(r, 25000); }));
    // Store config so pushsubscriptionchange can re-register without app being open
    if (d.workerUrl) _swWorkerUrl = d.workerUrl;
    if (d.syncKey) _swSyncKey = d.syncKey;
    // Persist config to Cache API so notificationclick can read it even if SW was killed
    if (d.workerUrl && d.syncKey) {
      caches.open('lbp-config-v1').then(function(cache) {
        cache.put(new Request('https://lbp.local/config'), new Response(JSON.stringify({workerUrl: d.workerUrl, syncKey: d.syncKey})));
      }).catch(function(){});
    }
    var now = Date.now();
    (d.alarms || []).forEach(function(a) {
      if (a.triggerAt > now && !_timers[a.alarmId])
        scheduleOne(a.alarmId, a.triggerAt, a.title, a.body, a.vibration, a.ir);
    });
    if (e.source) e.source.postMessage({ type: 'KEEPALIVE_ACK' });
    return;
  }
  if (d.type === 'SCHEDULE_ALARM') {
    scheduleOne(d.alarmId, d.triggerAt, d.title, d.body, d.vibration, d.ir);
    return;
  }
  if (d.type === 'CANCEL_ALARM') {
    if (_timers[d.alarmId]) { clearTimeout(_timers[d.alarmId]); delete _timers[d.alarmId]; }
    return;
  }
  if (d.type === 'CHECK_MISSED') {
    var now2 = Date.now();
    e.waitUntil(caches.open('lbp-fired-v1').then(function(fc) {
      return fc.keys().then(function(keys) {
        var fired = keys.map(function(k) { var pr = k.url.split('/fired/'); return pr[1] ? decodeURIComponent(pr[1]) : ''; });
        return Promise.all((d.alarms || []).map(function(a) {
          var age = now2 - a.triggerAt;
          // 15 minutos, no 1 hora: misma razon que la repesca de periodicsync.
          if (age >= 0 && age < 15 * 60000) {
            var fkey = 'm_' + a.alarmId;
            if (fired.indexOf(fkey) !== -1) return;  // ya mostrada antes → no repetir
            return fc.put(new Request('https://lbp.local/fired/' + encodeURIComponent(fkey)), new Response(String(now2)))
              .then(function() { return showAlarm(a.title, '(Missed) ' + a.body, 'lbp_' + a.alarmId, a.vibration, a.ir); });
          } else if (a.triggerAt > now2) { scheduleOne(a.alarmId, a.triggerAt, a.title, a.body, a.vibration); }
        }));
      });
    }).catch(function(){}));
    return;
  }
});

// ── Handle notification action buttons ─────────────────────────
// Una migaja al Worker contando por donde paso un destino. Fire-and-forget: si
// falla, el click sigue su camino igual. Se lee con GET /ir-log?key=.
function _swMigaja(d) {
  var mandar = function() {
    if (!_swWorkerUrl || !_swSyncKey) return Promise.resolve();
    d.syncKey = _swSyncKey;
    d.v = SHELL_CACHE;
    try {
      return fetch(_swWorkerUrl + '/ir-log', { method: 'POST', body: JSON.stringify(d) })
        .catch(function(){});
    } catch (_e) { return Promise.resolve(); }
  };
  if (_swWorkerUrl && _swSyncKey) return mandar();
  // Devuelve promesa a proposito: el que la llama la mete en waitUntil. Sin eso
  // el navegador puede matar el fetch al terminar el evento y el rastro se
  // pierde justo cuando hace falta.
  // El service worker se muere y renace todo el tiempo: la config vive en cache.
  return caches.open('lbp-config-v1').then(function(c) {
    return c.match('https://lbp.local/config');
  }).then(function(r) {
    return r ? r.json() : null;
  }).then(function(cfg) {
    if (cfg) { _swWorkerUrl = cfg.workerUrl; _swSyncKey = cfg.syncKey; }
    return mandar();
  }).catch(function(){});
}

self.addEventListener('notificationclick', function(e) {
  e.notification.close();
  // Cancel cloud reminder alarms when user interacts with the notification
  var tag = e.notification.tag || '';
  var baseId = tag.indexOf('lbp_') === 0 ? tag.slice(4) : '';
  if (baseId && baseId.indexOf('_r') < 0) {
    var _doCancelReminders = function(wUrl, sKey) {
      if (!wUrl || !sKey) return;
      for (var _ri = 1; _ri <= 4; _ri++) {
        fetch(wUrl + '/alarm?key=' + encodeURIComponent(sKey) + '&id=' + encodeURIComponent(baseId + '_r' + _ri), {method: 'DELETE'}).catch(function(){});
      }
    };
    if (_swWorkerUrl && _swSyncKey) {
      _doCancelReminders(_swWorkerUrl, _swSyncKey);
    } else {
      // SW was killed and restarted — read config from Cache API
      caches.open('lbp-config-v1').then(function(cache) {
        return cache.match('https://lbp.local/config');
      }).then(function(resp) {
        return resp ? resp.json() : null;
      }).then(function(cfg) {
        if (cfg) { _swWorkerUrl = cfg.workerUrl; _swSyncKey = cfg.syncKey; }
        _doCancelReminders(_swWorkerUrl, _swSyncKey);
      }).catch(function(){});
    }
  }
  if (e.action === 'dismiss') return;
  // A donde lleva el click. Antes esto solo enfocaba o abria la app y nada mas:
  // "si le doy click a la notificacion solo me lleva a la app" (24-nov-2026).
  // La ruta puede venir del payload de un push, o sea de la red, asi que se
  // filtra aqui a letras minusculas y la app la vuelve a validar contra su lista
  // de pantallas. Con la app ABIERTA no alcanza con enfocar: hay que avisarle que
  // navegue, porque no se vuelve a cargar y no hay URL que leer.
  var _d = e.notification.data || {};
  var _ir = _d.ir && /^[a-z]+$/.test(String(_d.ir.ruta || '')) ? _d.ir : null;
  // 200: las reuniones de Google Calendar tienen ids de hasta 120 y el tope
  // de 64 de la v5.79 las cortaba, asi que no abrian la reunion.
  var _ref = _ir ? String(_ir.refId || '').slice(0, 200) : '';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(cs) {
      // Con una ventana viva se le avisa por mensaje (no se recarga, no hay URL
      // que leer); sin ninguna se abre una con el destino en la URL.
      var url = self.registration.scope;
      if (_ir) url += (url.indexOf('?') < 0 ? '?' : '&') + 'ir=' + encodeURIComponent(_ir.ruta)
                      + (_ref ? '&ref=' + encodeURIComponent(_ref) : '');
      var _mig = _ir ? _swMigaja({ paso: 'click', ruta: _ir.ruta, refId: _ref,
                                   clientes: cs.length, abre: cs.length ? '' : url })
                     : Promise.resolve();
      var _accion;
      if (cs.length) {
        try { cs[0].postMessage({ type: 'LBP_IR', ir: { ruta: _ir.ruta, refId: _ref } }); } catch (_e) {}
        _accion = cs[0].focus();
      } else {
        _accion = self.clients.openWindow(url);
      }
      return Promise.all([_accion, _mig]);
    })
  );
});
