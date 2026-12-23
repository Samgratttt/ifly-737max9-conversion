          // in the cockpit the tablet waits for a tap; after Restart System it starts right away
          var asked = Date.now(), playing = false, tapped = detectEFBTypeForStorage() === 'efb3';
          try { tapped = tapped || performance.navigation.type === 1; } catch (e) {}
          var hint = document.createElement('div');
          hint.id = 'm9TapHint';
          hint.textContent = 'Tap to open';
          hint.style.cssText = 'position:absolute;left:0;right:0;top:50%;margin-top:-0.6em;text-align:center;color:#fff;font:600 5.4vw/1.2 "Segoe UI Variable Display","Segoe UI",Roboto,sans-serif;visibility:hidden;pointer-events:none';
          splash.appendChild(hint);
          splash.addEventListener('click', function() {
            if (playing) {
              if (Date.now() - window.__efbBootSplash.startedAt > 400) finishBootSplash();
            } else if (!tapped) {
              tapped = true;
              playWhenChosen();
            }
          });
          function playWhenChosen() {
            var known = window.__efbBootGifBoot && window.__efbBootGifBoot.settingsLoaded;
            if (!known && Date.now() - asked < 3000) {
              setTimeout(playWhenChosen, 16);
              return;
            }
            if (!tapped) {
              hint.style.visibility = 'visible';
              return;
            }
            hint.style.display = 'none';
            img.src = resolveBootGifUrl() + '?t=' + Date.now();
            window.__efbBootSplash.startedAt = Date.now();
            playing = true;
            window.__efbBootSplash.active = true;
            if (img.complete && img.naturalWidth > 0) {
              scheduleBootGifFinishTimer();
            } else {
              setSplashFallbackTimer(getBootGifLoadTimeoutMs());
            }
          }
          playWhenChosen();
