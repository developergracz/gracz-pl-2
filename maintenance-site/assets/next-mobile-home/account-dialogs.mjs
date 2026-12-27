// Inactive account preview: same approved GRACZ NEXT dialog, scoped to the mobile shadow root.
export function mountAccountDialogs(root) {
  if (root.querySelector('dialog.account-dialog')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'account-dialog';
  dialog.setAttribute('aria-labelledby', 'account-title');
  dialog.innerHTML = `<button type="button" class="dialog-close" aria-label="Zamknij">✕</button><h2 id="account-title">Konto gracza</h2><p id="account-status" role="status" aria-live="polite"></p>
<section data-view="login"><form data-action="login"><label>E-mail lub login<input name="login" required maxlength="254" autocomplete="username"></label><label>Hasło<input name="password" type="password" required maxlength="256" autocomplete="current-password"></label><button type="button" data-password>Pokaż hasło</button><label class="check"><input type="checkbox" data-preview-option disabled>Zapamiętaj mnie — czas sesji ustala serwer</label><button type="submit">Zaloguj się</button></form><button class="switch-panel" data-open="recovery">Nie pamiętam hasła</button><button class="switch-panel" data-open="register">Przejdź do rejestracji</button></section>
<section data-view="register" hidden><form data-action="register"><label class="register-nick">Nick gracza<input name="username" required minlength="3" maxlength="32" pattern="[A-Za-z][A-Za-z0-9._-]{2,31}" autocomplete="username"></label><small>Dostępność nicku sprawdza serwer przy rejestracji.</small><label class="register-email">E-mail<input name="email" type="email" required maxlength="254" autocomplete="email"></label><label class="register-password">Hasło<input name="password" type="password" required minlength="15" maxlength="256" autocomplete="new-password"><small data-password-minimum>Min. 15 znaków</small></label><label class="register-repeat">Powtórz hasło<input name="repeat" type="password" required maxlength="256" autocomplete="new-password"></label><button type="button" data-password aria-pressed="false">Pokaż hasło</button><label class="check"><input name="terms" type="checkbox" required>Akceptuję regulamin (rejestracja będzie dostępna po opublikowaniu regulaminu).</label><label class="check"><input name="newsletter" type="checkbox" data-preview-option disabled>Chcę otrzymywać newsletter (zapis obecnie niedostępny).</label><div id="account-challenge">Weryfikacja antybotowa będzie dostępna po uruchomieniu rejestracji.</div><button type="submit">Załóż konto</button></form><button class="switch-panel" data-open="login">Przejdź do logowania</button><button class="switch-panel" data-open="resend">Wyślij ponownie link aktywacyjny</button></section>
<section data-view="recovery" hidden><form data-action="recovery"><label>E-mail<input name="email" type="email" required maxlength="254" autocomplete="email"></label><button type="submit">Wyślij link do zmiany hasła</button></form><button class="switch-panel" data-open="login">Wróć do logowania</button></section>
<section data-view="resend" hidden><form data-action="resend"><label>E-mail<input name="email" type="email" required maxlength="254" autocomplete="email"></label><label>Hasło<input name="password" type="password" required maxlength="256" autocomplete="current-password"></label><button type="submit">Wyślij link aktywacyjny</button></form><button class="switch-panel" data-open="login">Wróć do logowania</button></section>`;
  const status = dialog.querySelector('#account-status');
  const notices = {
    login: 'Logowanie jest jeszcze nieaktywne. Trwają prace nad jego uruchomieniem. Nie podawaj danych konta.',
    register: 'Rejestracja jest jeszcze nieaktywna. Trwają prace nad jej uruchomieniem. Nie podawaj danych konta.',
    recovery: 'Odzyskiwanie hasła jest jeszcze nieaktywne. Trwają prace nad jego uruchomieniem. Nie podawaj danych konta.',
    resend: 'Aktywacja konta jest jeszcze nieaktywna. Trwają prace nad jej uruchomieniem. Nie podawaj danych konta.',
  };
  const titles = {login:'Zaloguj się',register:'Załóż konto',recovery:'Odzyskaj hasło',resend:'Potwierdź e-mail'};
  let trigger;
  const forms = [...dialog.querySelectorAll('form')];
  for (const form of forms) {
    // No account data can leave this preview, including without its event handler.
    form.setAttribute('method','dialog');
    form.setAttribute('autocomplete','off');
    form.querySelectorAll('input').forEach(input => {
      input.removeAttribute('name');
      input.setAttribute('autocomplete','off');
    });
    form.querySelector('button[type=submit]').disabled = true;
    form.addEventListener('submit', event => event.preventDefault());
  }
  const clear = () => {
    forms.forEach(form => form.reset());
    dialog.querySelectorAll('input[type=password],input[data-preview-password]').forEach(input => {
      input.type = 'password';
      input.value = '';
    });
    dialog.querySelectorAll('[data-password]').forEach(button => {
      button.textContent = 'Pokaż hasło';
      button.setAttribute('aria-pressed','false');
    });
  };
  dialog.querySelectorAll('input[type=password]').forEach(input => input.dataset.previewPassword = '');
  const minimum = dialog.querySelector('[data-action=register] input[data-preview-password]');
  minimum.minLength = 6;
  dialog.querySelector('[data-password-minimum]').textContent = 'Min. 6 znaków';
  function show(view) {
    if (!Object.hasOwn(notices,view)) return;
    clear();
    dialog.querySelectorAll('[data-view]').forEach(section => section.hidden = section.dataset.view !== view);
    dialog.querySelector('#account-title').textContent = titles[view];
    status.textContent = notices[view];
  }
  function syncViewport() {
    const viewport = window.visualViewport;
    dialog.style.setProperty('--account-vv-height',(viewport?.height ?? window.innerHeight)+'px');
    dialog.style.setProperty('--account-vv-top',(viewport?.offsetTop ?? 0)+'px');
  }
  root.append(dialog);
  root.querySelectorAll('[data-account-open]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      trigger = link;
      root.querySelectorAll('header details[open]').forEach(item => item.open = false);
      show(link.dataset.accountOpen);
      syncViewport();
      if (!dialog.open) dialog.showModal();
    });
  });
  dialog.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click', () => show(button.dataset.open)));
  dialog.querySelectorAll('[data-password]').forEach(button => button.addEventListener('click', () => {
    const fields = [...button.closest('form').querySelectorAll('[data-preview-password]')];
    const reveal = fields[0]?.type === 'password';
    fields.forEach(input => input.type = reveal ? 'text' : 'password');
    button.textContent = reveal ? 'Ukryj hasło' : 'Pokaż hasło';
    button.setAttribute('aria-pressed', String(reveal));
  }));
  dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {clear();trigger?.focus({preventScroll:true});});
  window.visualViewport?.addEventListener('resize',syncViewport);
  window.visualViewport?.addEventListener('scroll',syncViewport);
  window.addEventListener('resize',syncViewport);
}
