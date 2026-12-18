(function(){
  'use strict';

  var CONTACT_API='https://gracz-contact-api.onrender.com/contact';
  var NEWSLETTER_API='https://gracz-contact-api.onrender.com/newsletter/subscribe';
  // F-02 controlled release: keep public opt-in disabled until separate Owner GO.
  // This flag is deliberately fail-closed; it does not probe or activate the API.
  var NEWSLETTER_PUBLIC_INTAKE_ENABLED=false;
  // Contact opt-in still uses the legacy HELD backend; keep this separate.
  var NEWSLETTER_CONTACT_OPTIN_ENABLED=false;
  var NEWSLETTER_MAINTENANCE_NOTICE='Zapisy do newslettera są tymczasowo niedostępne. W sprawie wycofania zgody otwórz stronę gracz.pl/newsletter/ i skorzystaj z kontaktu e-mail.';
  var CONTACT_EMAIL='czsocha@wp.pl';
  var dialog=null;
  var lastTrigger=null;
  var contactOpenedAt=0;
  var contactRequestKey='';
  var contactSending=false;
  var accountDialog=null;
  var accountLastTrigger=null;
  var newsletterSuccessDialog=null;
  var newsletterSuccessLastTrigger=null;
  var newsletterSignupDialog=null;
  var newsletterSignupLastTrigger=null;
  var footerNewsletterValidationSeq=0;

  function newRequestKey(){
    try{
      if(window.crypto&&typeof window.crypto.randomUUID==='function')return window.crypto.randomUUID();
      if(window.crypto&&typeof window.crypto.getRandomValues==='function'){
        var bytes=new Uint8Array(24);
        window.crypto.getRandomValues(bytes);
        return Array.prototype.map.call(bytes,function(value){return value.toString(16).padStart(2,'0');}).join('');
      }
    }catch(_){}
    return 'contact-'+Date.now()+'-'+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2);
  }

  function loadPortalSearch(){
    if(!document.querySelector('[data-modal="search"],[data-gracz-search]'))return;

    if(!document.querySelector('link[data-gracz-search-style]')){
      var link=document.createElement('link');
      link.rel='stylesheet';
      link.href='/assets/search.css?v=nav-scale-r5';
      link.setAttribute('data-gracz-search-style','');
      document.head.appendChild(link);
    }

    function loadEngine(){
      if(window.GraczSearch||document.querySelector('script[data-gracz-search-script]'))return;
      var engine=document.createElement('script');
      engine.src='/assets/search.js?v=r4-complete-turbo1';
      engine.async=false;
      engine.setAttribute('data-gracz-search-script','');
      document.head.appendChild(engine);
    }

    if(window.GRACZ_SEARCH_INDEX){
      loadEngine();
      return;
    }

    if(!document.querySelector('script[data-gracz-search-index]')){
      var index=document.createElement('script');
      index.src='/assets/search-index.js?v=r4-complete';
      index.async=false;
      index.setAttribute('data-gracz-search-index','');
      index.addEventListener('load',loadEngine,{once:true});
      document.head.appendChild(index);
    }
  }

  function ensureStyles(){
    var existing=document.querySelector('link[data-contact-modal-style]');
    if(existing){
      if(existing.sheet)return Promise.resolve();
      return new Promise(function(resolve){
        existing.addEventListener('load',resolve,{once:true});
        existing.addEventListener('error',resolve,{once:true});
      });
    }
    return new Promise(function(resolve){
      var link=document.createElement('link');
      link.rel='stylesheet';
      link.href='/assets/contact-modal.css?v=r8';
      link.setAttribute('data-contact-modal-style','');
      link.addEventListener('load',resolve,{once:true});
      link.addEventListener('error',resolve,{once:true});
      document.head.appendChild(link);
    });
  }

  function modalMarkup(){
    return '<div class="contact-modal__panel">'+
      '<button class="contact-modal__close" type="button" data-contact-close aria-label="Zamknij formularz kontaktowy">×</button>'+
      '<span class="contact-modal__brand" aria-hidden="true">gracz<span>.pl</span></span>'+
      '<p class="contact-modal__eyebrow">Kontakt z gracz.pl</p>'+
      '<h2 id="contact-modal-title">Napisz do nas</h2>'+
      '<p class="contact-modal__intro">Masz pytanie, problem techniczny, pomysł na rozwój serwisu albo propozycję współpracy? Wypełnij formularz. Odpowiedź wyślemy na podany adres e-mail.</p>'+
      '<form class="contact-form" data-contact-form novalidate>'+
        '<div class="contact-form__row">'+
          '<div class="contact-field"><label for="contact-name">Imię i nazwisko</label><input id="contact-name" name="name" type="text" autocomplete="name" maxlength="80" placeholder="Jan Kowalski" required></div>'+
          '<div class="contact-field"><label for="contact-email">Adres e-mail</label><input id="contact-email" name="email" type="email" autocomplete="email" maxlength="254" placeholder="jan@example.pl" required></div>'+
        '</div>'+
        '<div class="contact-form__row">'+
          '<div class="contact-field"><label for="contact-category">Kategoria sprawy</label><select id="contact-category" name="category" required><option value="">Wybierz kategorię</option><option>Pytanie ogólne</option><option>Problem techniczny</option><option>Sugestia / pomysł</option><option>Współpraca / reklama</option><option>Prywatność / RODO</option><option>Inna sprawa</option></select></div>'+
          '<div class="contact-field"><label for="contact-subject">Temat</label><input id="contact-subject" name="subject" type="text" maxlength="120" placeholder="Krótko opisz sprawę" required></div>'+
        '</div>'+
        '<div class="contact-field"><label for="contact-message">Wiadomość</label><textarea id="contact-message" name="message" minlength="10" maxlength="4000" placeholder="Napisz, w czym możemy pomóc…" required></textarea><div class="contact-field__meta"><span>Minimum 10 znaków</span><span data-contact-count>0 / 4000</span></div></div>'+
        '<label class="contact-form__check"><input name="acknowledgement" type="checkbox" required><span>Potwierdzam zapoznanie się z <a href="/polityka-prywatnosci/#kontakt" target="_blank" rel="noopener">Polityką prywatności</a> i przyjmuję do wiadomości zasady przetwarzania danych w celu obsługi zgłoszenia.</span></label>'+
        '<label class="contact-form__check contact-form__newsletter"><input name="newsletter" type="checkbox"'+(NEWSLETTER_CONTACT_OPTIN_ENABLED?'':' disabled')+'><span><strong>Newsletter gracz.pl — opcjonalnie.</strong> Chcę otrzymywać informacje o nowych grach, poradnikach i rozwoju serwisu. Zapis wymaga osobnego potwierdzenia e-mail (double opt-in) i można go wycofać w każdej chwili. <a href="/polityka-prywatnosci/#newsletter" target="_blank" rel="noopener">Szczegóły</a>.</span></label>'+
        '<div class="contact-form__honeypot" aria-hidden="true"><label>Strona WWW<input name="website" type="text" tabindex="-1" autocomplete="off"></label></div>'+
        '<p class="contact-form__status" data-contact-status role="status" aria-live="polite"></p>'+
        '<div class="contact-form__actions"><button class="contact-form__submit" type="submit">Wyślij wiadomość</button><span class="contact-form__mail">lub napisz bezpośrednio: <a href="mailto:'+CONTACT_EMAIL+'">'+CONTACT_EMAIL+'</a></span></div>'+
        '<p class="contact-form__privacy"><strong>Dane osobowe:</strong> administratorem danych jest Czesław Socha. Dane z formularza służą do obsługi zgłoszenia i udzielenia odpowiedzi. <a href="/polityka-prywatnosci/#kontakt" target="_blank" rel="noopener">Szczegóły w Polityce prywatności</a>.</p>'+
        '<p class="contact-form__privacy"><strong>Bezpieczeństwo:</strong> nie podawaj w wiadomości haseł, numerów dokumentów, danych kart ani innych sekretów.</p>'+
      '</form>'+
    '</div>';
  }

  function ensureDialog(){
    if(dialog)return dialog;
    dialog=document.createElement('dialog');
    dialog.className='contact-modal';
    dialog.id='contact-modal';
    dialog.setAttribute('aria-labelledby','contact-modal-title');
    dialog.innerHTML=modalMarkup();
    document.body.appendChild(dialog);

    var form=dialog.querySelector('[data-contact-form]');
    if(!NEWSLETTER_CONTACT_OPTIN_ENABLED){
      var newsletterOption=form.querySelector('.contact-form__newsletter');
      if(newsletterOption){newsletterOption.hidden=true;newsletterOption.style.display='none';newsletterOption.setAttribute('aria-hidden','true');}
    }
    var message=form.elements.message;
    var count=dialog.querySelector('[data-contact-count]');
    var status=dialog.querySelector('[data-contact-status]');

    function setStatus(text,type){
      status.textContent=text||'';
      status.classList.toggle('is-error',type==='error');
      status.classList.toggle('is-success',type==='success');
    }

    message.addEventListener('input',function(){
      count.textContent=String(message.value.length)+' / 4000';
    });

    form.addEventListener('input',function(event){
      var field=event.target;
      if(field&&field.matches&&field.matches('input,select,textarea')){
        field.setAttribute('aria-invalid','false');
      }
    });

    dialog.addEventListener('click',function(event){
      if(event.target===dialog||event.target.closest('[data-contact-close]'))closeContact();
    });

    dialog.addEventListener('cancel',function(event){
      event.preventDefault();
      closeContact();
    });

    dialog.addEventListener('close',function(){
      document.body.classList.remove('contact-modal-open');
      if(lastTrigger&&document.contains(lastTrigger)){
        try{lastTrigger.focus();}catch(_){}
      }
      lastTrigger=null;
    });

    dialog.addEventListener('keydown',function(event){
      if(event.key!=='Tab')return;
      var focusables=Array.prototype.slice.call(dialog.querySelectorAll('button,input,select,textarea,a[href]')).filter(function(node){
        return !node.disabled&&node.tabIndex!==-1&&node.offsetParent!==null;
      });
      if(!focusables.length)return;
      var first=focusables[0],last=focusables[focusables.length-1];
      if(event.shiftKey&&document.activeElement===first){last.focus();event.preventDefault();}
      else if(!event.shiftKey&&document.activeElement===last){first.focus();event.preventDefault();}
    });

    form.addEventListener('submit',async function(event){
      event.preventDefault();
      if(contactSending)return;
      setStatus('');
      var fields=['name','email','category','subject','message','acknowledgement'];
      var valid=true;
      fields.forEach(function(name){
        var input=form.elements[name];
        if(!input)return;
        var ok=input.checkValidity();
        input.setAttribute('aria-invalid',ok?'false':'true');
        if(!ok)valid=false;
      });
      if(!valid){
        setStatus('Uzupełnij poprawnie wszystkie wymagane pola.','error');
        var firstInvalid=form.querySelector('[aria-invalid="true"]');
        if(firstInvalid)firstInvalid.focus();
        return;
      }

      var submit=form.querySelector('.contact-form__submit');
      contactSending=true;
      submit.disabled=true;
      submit.textContent='Wysyłanie…';

      var payload={
        name:String(form.elements.name.value||'').trim(),
        email:String(form.elements.email.value||'').trim(),
        category:String(form.elements.category.value||'').trim(),
        subject:String(form.elements.subject.value||'').trim(),
        message:String(form.elements.message.value||'').trim(),
        website:String(form.elements.website.value||'').trim(),
        acknowledgement:Boolean(form.elements.acknowledgement.checked),
        newsletter:Boolean(NEWSLETTER_CONTACT_OPTIN_ENABLED&&form.elements.newsletter&&form.elements.newsletter.checked),
        page:location.href,
        startedAt:contactOpenedAt
      };

      try{
        if(!contactRequestKey)contactRequestKey=newRequestKey();
        setStatus('Łączę z bezpiecznym kanałem gracz.pl. Przy pierwszym uruchomieniu może to potrwać kilkanaście sekund.');
        var response=await fetch(CONTACT_API,{
          method:'POST',
          headers:{
            'content-type':'application/json',
            'x-idempotency-key':contactRequestKey
          },
          body:JSON.stringify(payload),
          mode:'cors',
          credentials:'omit'
        });
        var body={};
        try{body=await response.json();}catch(_){}
        if(!response.ok||body.ok!==true){
          var safeMessage=body&&body.error&&typeof body.error.message==='string'?body.error.message:'Nie udało się wysłać wiadomości.';
          var requestError=new Error(safeMessage);
          requestError.isContactApiError=true;
          requestError.code=body&&body.error&&body.error.code?String(body.error.code):'';
          throw requestError;
        }
        var successMessage='Wiadomość została wysłana. Dziękujemy — odpowiemy na podany adres e-mail.';
        if(body.newsletter==='request_received'||body.newsletter==='confirmation_sent'){
          successMessage+=' Newsletter: zgłoszenie przyjęte do obsługi. Ta odpowiedź nie potwierdza statusu subskrypcji ani dostarczenia wiadomości. Jeśli link nie dotrze, skontaktuj się z obsługą przez stronę Kontakt. Ponowny zapis po wypisaniu może wymagać indywidualnej weryfikacji.';
        }else if(payload.newsletter&&body.newsletter==='temporarily_unavailable'){
          successMessage+=' Wiadomość kontaktowa dotarła poprawnie, ale potwierdzenie newslettera nie mogło zostać teraz wysłane.';
        }
        setStatus(successMessage,'success');
        form.reset();
        count.textContent='0 / 4000';
        contactOpenedAt=Date.now();
        contactRequestKey=newRequestKey();
      }catch(error){
        var message=error&&error.isContactApiError&&error.message
          ? error.message
          : 'Nie udało się wysłać wiadomości. Spróbuj ponownie za chwilę albo użyj linku e-mail obok przycisku.';
        setStatus(message,'error');
        var emailCodes=['INVALID_EMAIL','EMAIL_DOMAIN_NO_MX','EMAIL_DOMAIN_TYPO','DISPOSABLE_EMAIL','ADMIN_EMAIL_NOT_ALLOWED'];
        if(error&&emailCodes.indexOf(error.code)!==-1){
          form.elements.email.setAttribute('aria-invalid','true');
          form.elements.email.focus();
        }else{
          submit.focus();
        }
      }finally{
        contactSending=false;
        submit.disabled=false;
        submit.textContent='Wyślij wiadomość';
      }
    });

    return dialog;
  }

  async function openContact(trigger){
    checkNewsletterOnce();
    lastTrigger=trigger||document.activeElement;
    if(!contactSending){
      contactOpenedAt=Date.now();
      contactRequestKey=newRequestKey();
    }
    await ensureStyles();
    var target=ensureDialog();
    if(typeof target.showModal==='function')target.showModal();
    else target.setAttribute('open','');
    document.body.classList.add('contact-modal-open');
    window.setTimeout(function(){
      var first=target.querySelector('#contact-name');
      if(first)first.focus();
    },0);
  }

  function closeContact(){
    if(!dialog)return;
    if(typeof dialog.close==='function'&&dialog.open)dialog.close();
    else{
      dialog.removeAttribute('open');
      document.body.classList.remove('contact-modal-open');
      if(lastTrigger&&document.contains(lastTrigger))lastTrigger.focus();
      lastTrigger=null;
    }
  }


  function ensureAccountAccessStyles(){
    var existing=document.querySelector('link[data-account-access-style]');
    if(existing){
      if(existing.sheet)return Promise.resolve();
      return new Promise(function(resolve){
        existing.addEventListener('load',resolve,{once:true});
        existing.addEventListener('error',resolve,{once:true});
      });
    }
    return new Promise(function(resolve){
      var link=document.createElement('link');
      link.rel='stylesheet';
      link.href='/assets/account-access-premium.css?v=r3';
      link.setAttribute('data-account-access-style','');
      link.addEventListener('load',resolve,{once:true});
      link.addEventListener('error',resolve,{once:true});
      document.head.appendChild(link);
    });
  }

  function accountAccessMarkup(){
    return '<div class="account-access__panel">'+
      '<button class="account-access__close" type="button" data-account-close aria-label="Zamknij okno">×</button>'+
      '<div class="account-access__topline">'+
        '<span class="account-access__brand" aria-hidden="true">gracz<span>.pl</span></span>'+
        '<span class="account-access__status"><i aria-hidden="true"></i>System kont w przygotowaniu</span>'+
      '</div>'+
      '<div class="account-access__hero">'+
        '<p class="account-access__eyebrow">Konto gracza · FULL MAX PREMIUM</p>'+
        '<h2 id="account-access-title">Konto gracza jest w przygotowaniu</h2>'+
        '<p id="account-access-intro" class="account-access__intro"></p>'+
      '</div>'+
      '<section class="account-access__newsletter" aria-labelledby="account-access-newsletter-title">'+
        '<div class="account-access__newsletter-icon" aria-hidden="true"><span>✦</span></div>'+
        '<div class="account-access__newsletter-copy">'+
          '<p class="account-access__newsletter-kicker">Bądź na bieżąco</p>'+
          '<h3 id="account-access-newsletter-title">Nie czekaj na start kont graczy</h3>'+
          '<p>Możesz już teraz zapisać się do naszego newslettera, aby otrzymywać najważniejsze informacje o uruchomieniu kont, nowych grach, funkcjach społecznościowych i rozwoju gracz.pl.</p>'+
          '<ul class="account-access__benefits">'+
            '<li><span aria-hidden="true">✓</span>informacja o starcie logowania i rejestracji</li>'+
            '<li><span aria-hidden="true">✓</span>zapowiedzi nowych gier, Academy i funkcji</li>'+
            '<li><span aria-hidden="true">✓</span>najważniejsze aktualizacje gracz.pl w jednym miejscu</li>'+
          '</ul>'+
          '<button class="account-access__newsletter-cta" type="button" data-account-newsletter-open aria-haspopup="dialog" aria-controls="newsletter-signup-modal"><span>Zapisz się do naszego newslettera</span><b aria-hidden="true">→</b></button>'+
          '<p class="account-access__consent">Zapis jest dobrowolny, wymaga potwierdzenia e-mail (double opt-in) i można go wycofać w każdej chwili.</p>'+
        '</div>'+
      '</section>'+
      '<div class="account-access__footer">'+
        '<span>gracz.pl · gry · Academy · społeczność</span>'+
        '<button type="button" class="account-access__back" data-account-close>Wróć do serwisu</button>'+
      '</div>'+
    '</div>';
  }

  function ensureAccountDialog(){
    if(accountDialog)return accountDialog;
    accountDialog=document.createElement('dialog');
    accountDialog.className='account-access';
    accountDialog.id='account-access-modal';
    accountDialog.setAttribute('aria-labelledby','account-access-title');
    accountDialog.setAttribute('aria-describedby','account-access-intro');
    accountDialog.innerHTML=accountAccessMarkup();
    document.body.appendChild(accountDialog);

    accountDialog.addEventListener('click',function(event){
      var signup=event.target.closest('[data-account-newsletter-open]');
      if(signup){
        event.preventDefault();
        // Switch the modals in place: return focus to the original login/register
        // button once the newsletter flow is closed.
        var origin=accountLastTrigger||signup;
        closeAccountAccess();
        void openNewsletterSignup(origin);
        return;
      }
      if(event.target===accountDialog||event.target.closest('[data-account-close]'))closeAccountAccess();
    });

    accountDialog.addEventListener('cancel',function(event){
      event.preventDefault();
      closeAccountAccess();
    });

    accountDialog.addEventListener('close',function(){
      // Don't steal focus or clear the modal state when transitioning to signup.
      if(!newsletterSignupDialog||!newsletterSignupDialog.open){
        document.body.classList.remove('account-access-open');
        if(accountLastTrigger&&document.contains(accountLastTrigger)){
          try{accountLastTrigger.focus();}catch(_){}
        }
      }
      accountLastTrigger=null;
    });

    accountDialog.addEventListener('keydown',function(event){
      if(event.key!=='Tab')return;
      var focusables=Array.prototype.slice.call(accountDialog.querySelectorAll('button,a[href]')).filter(function(node){
        return !node.disabled&&node.tabIndex!==-1&&node.offsetParent!==null;
      });
      if(!focusables.length)return;
      var first=focusables[0],last=focusables[focusables.length-1];
      if(event.shiftKey&&document.activeElement===first){last.focus();event.preventDefault();}
      else if(!event.shiftKey&&document.activeElement===last){first.focus();event.preventDefault();}
    });

    return accountDialog;
  }

  async function openAccountAccess(mode,trigger){
    accountLastTrigger=trigger||document.activeElement;
    await ensureAccountAccessStyles();
    var target=ensureAccountDialog();
    var title=target.querySelector('#account-access-title');
    var intro=target.querySelector('#account-access-intro');

    if(mode==='register'){
      title.textContent='Załóż konto — funkcja już powstaje';
      intro.textContent='Przygotowujemy bezpieczną rejestrację i profil gracza połączony z grami, Academy, rankingami i społecznością gracz.pl.';
    }else{
      title.textContent='Logowanie — funkcja już powstaje';
      intro.textContent='System logowania i kont graczy jest w trakcie przygotowania. Po uruchomieniu jedno konto połączy Twoje gry, Academy, postępy i funkcje społecznościowe.';
    }

    if(typeof target.showModal==='function')target.showModal();
    else target.setAttribute('open','');
    document.body.classList.add('account-access-open');
    window.setTimeout(function(){
      var cta=target.querySelector('.account-access__newsletter-cta');
      if(cta)cta.focus();
    },0);
  }

  function closeAccountAccess(){
    if(!accountDialog)return;
    if(typeof accountDialog.close==='function'&&accountDialog.open)accountDialog.close();
    else{
      accountDialog.removeAttribute('open');
      document.body.classList.remove('account-access-open');
      if(accountLastTrigger&&document.contains(accountLastTrigger)){
        try{accountLastTrigger.focus();}catch(_){}
      }
      accountLastTrigger=null;
    }
  }


  function newsletterSuccessMarkup(alreadySubscribed){
    return '<div class="account-access__panel newsletter-success__panel">'+
      '<button class="account-access__close" type="button" data-newsletter-success-close aria-label="Zamknij okno">×</button>'+
      '<div class="account-access__topline">'+
        '<span class="account-access__brand" aria-hidden="true">gracz<span>.pl</span></span>'+
        '<span class="account-access__status"><i aria-hidden="true"></i>Newsletter · informacja o zapisie</span>'+
      '</div>'+
      '<div class="account-access__hero newsletter-success__hero">'+
        '<p class="account-access__eyebrow">Newsletter gracz.pl · FULL MAX PREMIUM</p>'+
        '<h2 id="newsletter-success-title">'+(alreadySubscribed?'Ten adres już jest w naszym newsletterze':'Sprawdź swoją subskrypcję')+'</h2>'+
        '<p id="newsletter-success-intro" class="account-access__intro">'+(alreadySubscribed?'System potwierdził, że ten adres ma aktywną subskrypcję newslettera gracz.pl. Nie wysłano kolejnego linku potwierdzającego.':'Zgłoszenie przyjęto. Sprawdź skrzynkę i potwierdź nowy zapis. Przyjęcie zgłoszenia nie potwierdza doręczenia. Jeśli link nie dotrze, skontaktuj się z obsługą przez stronę Kontakt; ponowny zapis po wypisaniu może wymagać indywidualnej weryfikacji.')+'</p>'+
      '</div>'+
      '<section class="account-access__newsletter newsletter-success__card" aria-labelledby="newsletter-success-card-title">'+
        '<div class="account-access__newsletter-icon newsletter-success__icon" aria-hidden="true"><span>✓</span></div>'+
        '<div class="account-access__newsletter-copy">'+
          '<p class="account-access__newsletter-kicker">Newsletter gracz.pl</p>'+
          '<h3 id="newsletter-success-card-title">'+(alreadySubscribed?'Subskrypcja jest aktywna':'Sprawdź, czy adres jest już zapisany')+'</h3>'+
          '<p>'+(alreadySubscribed?'Ten adres już jest w naszym newsletterze. Nie trzeba ponawiać zapisu, ponownie potwierdzać zgody ani czekać na nowy e-mail.':'<strong>Masz już aktywną subskrypcję?</strong> Nie musisz robić nic więcej. <strong>Zapisujesz się pierwszy raz?</strong> Sprawdź pocztę i potwierdź zapis otrzymanym linkiem.')+'</p>'+
          '<ul class="account-access__benefits">'+
            '<li><span aria-hidden="true">✓</span>aktywnych adresów nie zapisujemy ponownie</li>'+
            '<li><span aria-hidden="true">✓</span>nowy zapis wymaga potwierdzenia e-mail</li>'+
            '<li><span aria-hidden="true">✓</span>z newslettera możesz wypisać się w każdej chwili</li>'+
          '</ul>'+
          (alreadySubscribed
            ?'<button class="account-access__newsletter-cta newsletter-success__cta" type="button" data-newsletter-success-close><span>Rozumiem — wróć do gracz.pl</span><b aria-hidden="true">→</b></button>'
            :'<a class="account-access__newsletter-cta newsletter-success__cta" href="/newsletter/#nl-status-panel"><span>Sprawdź status swojego adresu</span><b aria-hidden="true">→</b></a>')+
          '<p class="account-access__consent">'+(alreadySubscribed?'Aktywna subskrypcja nie została zmieniona. Z newslettera możesz wypisać się w każdej chwili.':'Po potwierdzeniu dostępu do skrzynki linkiem e-mail ważnym 15 minut możesz także zobaczyć swój aktualny status.')+'</p>'+
          '<p class="account-access__consent">Jeżeli wiadomości nie ma w Odebranych, sprawdź także folder Spam lub Oferty. Ponowne zgłoszenie nie powoduje wysłania kolejnego linku, jeśli poprzedni nadal jest ważny.</p>'+
        '</div>'+
      '</section>'+
      '<div class="account-access__footer">'+
        '<span>gracz.pl · bezpieczny zapis double opt-in</span>'+
        '<button type="button" class="account-access__back" data-newsletter-success-close>Wróć do serwisu</button>'+
      '</div>'+
    '</div>';
  }

  function ensureNewsletterSuccessDialog(){
    if(newsletterSuccessDialog)return newsletterSuccessDialog;
    newsletterSuccessDialog=document.createElement('dialog');
    newsletterSuccessDialog.className='account-access newsletter-success';
    newsletterSuccessDialog.id='newsletter-success-modal';
    newsletterSuccessDialog.setAttribute('aria-labelledby','newsletter-success-title');
    newsletterSuccessDialog.setAttribute('aria-describedby','newsletter-success-intro');
    newsletterSuccessDialog.innerHTML=newsletterSuccessMarkup();
    document.body.appendChild(newsletterSuccessDialog);

    newsletterSuccessDialog.addEventListener('click',function(event){
      if(event.target===newsletterSuccessDialog||event.target.closest('[data-newsletter-success-close]'))closeNewsletterSuccess();
    });

    newsletterSuccessDialog.addEventListener('cancel',function(event){
      event.preventDefault();
      closeNewsletterSuccess();
    });

    newsletterSuccessDialog.addEventListener('close',function(){
      document.body.classList.remove('account-access-open');
      if(newsletterSuccessLastTrigger&&document.contains(newsletterSuccessLastTrigger)){
        try{newsletterSuccessLastTrigger.focus();}catch(_){}
      }
      newsletterSuccessLastTrigger=null;
    });

    newsletterSuccessDialog.addEventListener('keydown',function(event){
      if(event.key!=='Tab')return;
      var focusables=Array.prototype.slice.call(newsletterSuccessDialog.querySelectorAll('button,a[href]')).filter(function(node){
        return !node.disabled&&node.tabIndex!==-1&&node.offsetParent!==null;
      });
      if(!focusables.length)return;
      var first=focusables[0],last=focusables[focusables.length-1];
      if(event.shiftKey&&document.activeElement===first){last.focus();event.preventDefault();}
      else if(!event.shiftKey&&document.activeElement===last){first.focus();event.preventDefault();}
    });

    return newsletterSuccessDialog;
  }

  async function openNewsletterSuccess(trigger,state){
    newsletterSuccessLastTrigger=trigger||document.activeElement;
    ensureFooterNewsletterStyles();
    await ensureAccountAccessStyles();
    var target=ensureNewsletterSuccessDialog();
    target.innerHTML=newsletterSuccessMarkup(state==='already_subscribed');
    if(typeof target.showModal==='function')target.showModal();
    else target.setAttribute('open','');
    document.body.classList.add('account-access-open');
    window.setTimeout(function(){
      var primary=target.querySelector('.newsletter-success__cta');
      if(primary)primary.focus();
    },0);
  }

  function closeNewsletterSuccess(){
    if(!newsletterSuccessDialog)return;
    if(typeof newsletterSuccessDialog.close==='function'&&newsletterSuccessDialog.open)newsletterSuccessDialog.close();
    else{
      newsletterSuccessDialog.removeAttribute('open');
      document.body.classList.remove('account-access-open');
      if(newsletterSuccessLastTrigger&&document.contains(newsletterSuccessLastTrigger)){
        try{newsletterSuccessLastTrigger.focus();}catch(_){}
      }
      newsletterSuccessLastTrigger=null;
    }
  }

  // Global newsletter action: reuses the existing footer POST, validation,
  // verified readiness check and double-opt-in response flow.
  function newsletterSignupMarkup(){
    return "<div class=\"account-access__panel newsletter-signup__panel newsletter-r3-card\"><button class=\"account-access__close\" type=\"button\" data-newsletter-signup-close aria-label=\"Zamknij okno\">×</button><div class=\"newsletter-r3-hero\"><svg class=\"newsletter-r3-art\" viewBox=\"0 0 144 128\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 53 72 9l60 44v61H12Z\" fill=\"#08a99f\" stroke=\"#65f8e8\" stroke-width=\"2\"/><rect x=\"33\" y=\"23\" width=\"79\" height=\"65\" rx=\"10\" fill=\"#f4fffc\" transform=\"rotate(-8 72 56)\"/><path d=\"M54 43h30c7 0 11 7 13 16l2 7c1 7-6 9-10 4l-8-8H57l-8 8c-4 5-11 3-10-4l2-7c2-9 6-16 13-16Z\" fill=\"#00605b\"/><path d=\"M51 51v12m-6-6h12\" stroke=\"#fff\" stroke-width=\"3\" stroke-linecap=\"round\"/><circle cx=\"84\" cy=\"53\" r=\"2.5\" fill=\"#fff\"/><circle cx=\"91\" cy=\"60\" r=\"2.5\" fill=\"#fff\"/><path d=\"m12 53 60 38 60-38v61H12Z\" fill=\"#00a49a\" stroke=\"#8affef\" stroke-width=\"2\" stroke-linejoin=\"round\"/><path d=\"m12 114 42-35m78 35L90 79\" stroke=\"#5af4e1\" stroke-width=\"2\"/><path d=\"M13 25 6 15m126 10 7-10M72 5V0\" stroke=\"#73fff2\" stroke-width=\"3\" stroke-linecap=\"round\"/></svg><div class=\"newsletter-r3-heading\"><h2 id=\"newsletter-signup-title\">Nasz <span>Newsletter</span></h2><p id=\"newsletter-signup-intro\">Bądź zawsze na bieżąco z <strong class=\"newsletter-r3-logo\">gracz<b>.pl</b></strong></p></div></div><ul class=\"newsletter-r3-benefits\"><li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M7 6h10c3 0 4 3 5 8 1 5-2 6-4 3l-3-3H9l-3 3c-2 3-5 2-4-3 1-5 2-8 5-8Z\"/><path d=\"M7 9v5m-2.5-2.5h5M16 10h.01m3 3h.01\"/></svg><span>Nowe gry i aktualizacje</span></li><li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M7 3h10v6a5 5 0 0 1-10 0V3ZM7 5H3v3a4 4 0 0 0 4 4m10-7h4v3a4 4 0 0 1-4 4M12 14v6m-5 1h10\"/></svg><span>Turnieje i wydarzenia</span></li><li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"3\" y=\"7\" width=\"18\" height=\"4\" rx=\"1\"/><path d=\"M5 11v10h14V11M12 7v14M12 7c-7 0-7-7-3-5 2 1 3 5 3 5Zm0 0c7 0 7-7 3-5-2 1-3 5-3 5Z\"/></svg><span>Konkursy i nagrody</span></li><li><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 9h5l12-5v16L8 15H3ZM8 15l2 6h3l-2-5M20 9l2-1m-2 7 2 1\"/></svg><span>Ważne informacje</span></li></ul><section class=\"newsletter-signup__card\"><form data-newsletter class=\"newsletter-signup__form\" novalidate><label class=\"newsletter-signup__label\" for=\"newsletter-signup-email\">Twój adres e-mail</label><span class=\"newsletter-signup__email-field\"><span class=\"newsletter-signup__email-icon\" aria-hidden=\"true\">✉</span><input id=\"newsletter-signup-email\" name=\"email\" type=\"email\" placeholder=\"Wpisz swój adres e-mail\" autocomplete=\"email\" required></span><button type=\"submit\">Zapisz się do newslettera</button></form></section></div>";
  }

  var newsletterLightStylesPromise;
  function ensureNewsletterLightStyles(){
    if(!newsletterLightStylesPromise)newsletterLightStylesPromise=new Promise(function(resolve){
      var link=document.createElement('link');
      link.rel='stylesheet';
      link.href='/assets/newsletter-light-r1.css?v=r1';
      link.addEventListener('load',resolve,{once:true});
      link.addEventListener('error',resolve,{once:true});
      document.head.appendChild(link);
    });
    return newsletterLightStylesPromise;
  }

  function restoreNewsletterSignupFocus(){
    var trigger=newsletterSignupLastTrigger;
    var fallback=document.querySelector('.site-header .burger');
    if(trigger&&document.contains(trigger)&&trigger.offsetParent!==null){
      try{trigger.focus();}catch(_){}
    }else if(fallback&&fallback.offsetParent!==null){
      fallback.focus();
    }
    newsletterSignupLastTrigger=null;
  }

  function ensureNewsletterSignupDialog(){
    if(newsletterSignupDialog)return newsletterSignupDialog;
    var target=document.createElement('dialog');
    target.className='account-access newsletter-signup';
    target.id='newsletter-signup-modal';
    target.setAttribute('aria-labelledby','newsletter-signup-title');
    target.setAttribute('aria-describedby','newsletter-signup-intro');
    target.innerHTML=newsletterSignupMarkup();
    document.body.appendChild(target);
    target.addEventListener('click',function(event){
      if(event.target===target||event.target.closest('[data-newsletter-signup-close]'))closeNewsletterSignup();
    });
    target.addEventListener('cancel',function(event){
      event.preventDefault();
      closeNewsletterSignup();
    });
    target.addEventListener('close',function(){
      if(!newsletterSuccessDialog||!newsletterSuccessDialog.open)document.body.classList.remove('account-access-open');
      restoreNewsletterSignupFocus();
    });
    newsletterSignupDialog=target;
    enhanceFooterNewsletter(target.querySelector('form[data-newsletter]'));
    return target;
  }

  async function openNewsletterSignup(trigger){
    checkNewsletterOnce();
    newsletterSignupLastTrigger=trigger||document.activeElement;
    ensureFooterNewsletterStyles();
    await ensureAccountAccessStyles();
    await ensureNewsletterLightStyles();
    var target=ensureNewsletterSignupDialog();
    if(typeof target.showModal==='function'){
      if(!target.open)target.showModal();
    }else target.setAttribute('open','');
    document.body.classList.add('account-access-open');
    var focusTarget=NEWSLETTER_PUBLIC_INTAKE_ENABLED
      ?target.querySelector('input[type="email"]')
      :target.querySelector('[data-newsletter-signup-close]');
    if(focusTarget)focusTarget.focus();
  }

  function closeNewsletterSignup(){
    if(!newsletterSignupDialog)return;
    if(typeof newsletterSignupDialog.close==='function'&&newsletterSignupDialog.open){
      newsletterSignupDialog.close();
    }else{
      newsletterSignupDialog.removeAttribute('open');
      document.body.classList.remove('account-access-open');
      restoreNewsletterSignupFocus();
    }
  }

  function initHeaderNewsletterTriggers(){
    document.querySelectorAll('.site-header .forum-trigger,.site-header [data-newsletter-open]').forEach(function(button){
      button.textContent='Newsletter';
      button.removeAttribute('data-modal');
      button.setAttribute('data-newsletter-open','');
      button.setAttribute('aria-haspopup','dialog');
      button.setAttribute('aria-controls','newsletter-signup-modal');
      button.classList.add('newsletter-trigger');
    });
  }

  function ensureFooterNewsletterStyles(){
    if(document.querySelector('link[data-footer-newsletter-style]'))return;
    var link=document.createElement('link');
    link.rel='stylesheet';
    link.href='/assets/footer-newsletter.css?v=r29-premium-email-field-20261101';
    link.setAttribute('data-footer-newsletter-style','');
    document.head.appendChild(link);
  }

  function setFooterNewsletterStatus(form,text,type){
    var status=form.querySelector('[data-footer-newsletter-status]');
    if(!status)return;
    status.textContent=text||'';
    status.classList.toggle('is-error',type==='error');
    if(!NEWSLETTER_PUBLIC_INTAKE_ENABLED){
      var manual=document.createElement('a');
      manual.href='/newsletter/#nl-maintenance-notice';
      manual.textContent='Informacja o niedostępności i wycofaniu zgody';
      status.appendChild(document.createTextNode(' '));
      status.appendChild(manual);
    }
  }

  // Premium field-level validation; unlike reportValidity(), never opens Chrome bubbles.
  function setFooterNewsletterFieldError(form,field,message){
    var node=form.querySelector('[data-footer-newsletter-error="'+field+'"]');
    var control=form.elements[field];
    if(!node||!control)return;
    node.textContent=message||'';
    if(message)control.setAttribute('aria-invalid','true');
    else control.removeAttribute('aria-invalid');
  }

  function validateFooterNewsletter(form){
    var email=form.elements.email;
    var consent=form.elements.consent;
    if(!email||!consent)return false;

    var address=String(email.value||'').trim();
    var emailError='';
    if(!address)emailError='Podaj adres e-mail, aby zapisać się do newslettera.';
    else if((email.validity&&!email.validity.valid)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)){
      emailError='Sprawdź adres e-mail. Wpisz go w formacie nazwa@domena.pl.';
    }
    var consentError=consent.checked?'':'Zaznacz zgodę na newsletter, aby kontynuować.';
    setFooterNewsletterFieldError(form,'email',emailError);
    setFooterNewsletterFieldError(form,'consent',consentError);
    if(emailError||consentError){
      (emailError?email:consent).focus();
      return false;
    }
    return true;
  }

  function enhanceFooterNewsletter(form){
    if(form.classList.contains('footer-newsletter-live'))return;
    var email=form.querySelector('input[type="email"]');
    var submit=form.querySelector('button[type="submit"]');
    if(!email||!submit)return;

    if(!form.closest('footer') || document.documentElement.dataset.globalMobile!=='pending')
      ensureFooterNewsletterStyles();
    form.classList.add('footer-newsletter-live');
    form.setAttribute('aria-label','Zapis do newslettera gracz.pl');
    form.dataset.newsletterOpenedAt=String(Date.now());
    form.noValidate=true;

    email.name='email';
    email.required=true;
    email.maxLength=254;
    email.autocomplete='email';
    email.setAttribute('inputmode','email');

    var uniqueId=String(++footerNewsletterValidationSeq);
    var emailError=document.createElement('p');
    emailError.className='footer-newsletter-validation';
    emailError.id='footer-newsletter-email-error-'+uniqueId;
    emailError.setAttribute('data-footer-newsletter-error','email');
    emailError.setAttribute('role','status');
    emailError.setAttribute('aria-live','polite');
    submit.insertAdjacentElement('afterend',emailError);
    email.setAttribute('aria-describedby',((email.getAttribute('aria-describedby')||'')+' '+emailError.id).trim());
    email.addEventListener('input',function(){setFooterNewsletterFieldError(form,'email','');});

    var consent=document.createElement('label');
    consent.className='footer-newsletter-consent';
    consent.setAttribute('data-footer-newsletter-consent','');
    consent.innerHTML='<input name="consent" type="checkbox" required><span>Chcę otrzymywać newsletter gracz.pl. Zapis jest dobrowolny, wymaga potwierdzenia e-mail i można go wycofać w każdej chwili. <a href="/polityka-prywatnosci/#newsletter">Polityka prywatności</a>.</span>';
    form.appendChild(consent);
    var consentInput=consent.querySelector('input[name="consent"]');
    var consentError=document.createElement('p');
    consentError.className='footer-newsletter-validation footer-newsletter-validation--consent';
    consentError.id='footer-newsletter-consent-error-'+uniqueId;
    consentError.setAttribute('data-footer-newsletter-error','consent');
    consentError.setAttribute('role','status');
    consentError.setAttribute('aria-live','polite');
    form.appendChild(consentError);
    if(consentInput){
      consentInput.setAttribute('aria-describedby',((consentInput.getAttribute('aria-describedby')||'')+' '+consentError.id).trim());
      consentInput.addEventListener('change',function(){setFooterNewsletterFieldError(form,'consent','');});
    }

    var honeypot=document.createElement('div');
    honeypot.className='footer-newsletter-honeypot';
    honeypot.setAttribute('aria-hidden','true');
    honeypot.innerHTML='<label>Strona WWW<input name="website" type="text" tabindex="-1" autocomplete="off"></label>';
    form.appendChild(honeypot);

    var status=document.createElement('p');
    status.className='footer-newsletter-status';
    status.setAttribute('data-footer-newsletter-status','');
    status.setAttribute('role','status');
    status.setAttribute('aria-live','polite');
    form.appendChild(status);
    if(!NEWSLETTER_PUBLIC_INTAKE_ENABLED){
      email.disabled=true;
      submit.disabled=true;
      if(consentInput)consentInput.disabled=true;
      setFooterNewsletterStatus(form,NEWSLETTER_MAINTENANCE_NOTICE,'error');
    }else{
      email.disabled=false;
      submit.disabled=false;
      if(consentInput)consentInput.disabled=false;
    }
  }

  function initFooterNewsletters(){
    var forms=document.querySelectorAll('form[data-newsletter]');
    if(!forms.length)return;
    Array.prototype.forEach.call(forms,enhanceFooterNewsletter);
  }

  async function submitFooterNewsletter(form){
    if(!NEWSLETTER_PUBLIC_INTAKE_ENABLED){
      setFooterNewsletterStatus(form,NEWSLETTER_MAINTENANCE_NOTICE,'error');
      return;
    }
    if(form.dataset.newsletterSending==='1')return;
    var email=form.elements.email;
    var consent=form.elements.consent;
    var submit=form.querySelector('button[type="submit"]');
    if(!email||!consent||!submit)return;

    setFooterNewsletterStatus(form,'');
    if(!validateFooterNewsletter(form))return;

    form.dataset.newsletterSending='1';
    submit.disabled=true;
    var originalText=submit.textContent;
    submit.textContent='Wysyłanie…';
    setFooterNewsletterStatus(form,'Łączę z bezpiecznym kanałem gracz.pl. Przy pierwszym uruchomieniu może to potrwać kilkanaście sekund.');

    var controller=new AbortController();
    var timer=window.setTimeout(function(){controller.abort();},30000);
    try{
      var response=await fetch(NEWSLETTER_API,{
        method:'POST',
        headers:{'content-type':'application/json'},
        body:JSON.stringify({
          name:'',
          email:String(email.value||'').trim(),
          consent:Boolean(consent.checked),
          website:String(form.elements.website&&form.elements.website.value||'').trim(),
          startedAt:Number(form.dataset.newsletterOpenedAt||Date.now())
        }),
        mode:'cors',
        credentials:'omit',
        signal:controller.signal
      });
      var body={};
      try{body=await response.json();}catch(_){}
      if(!response.ok||body.ok!==true){
        var safeMessage=body&&body.error&&typeof body.error.message==='string'
          ?body.error.message
          :'Nie udało się rozpocząć zapisu. Spróbuj ponownie za chwilę.';
        var error=new Error(safeMessage);
        error.code=body&&body.error&&body.error.code?String(body.error.code):'';
        throw error;
      }

      setFooterNewsletterStatus(form,'');
      form.reset();
      form.dataset.newsletterOpenedAt=String(Date.now());
      if(body.state!=='request_received'&&body.state!=='already_subscribed')
        throw new Error('Nie można potwierdzić odpowiedzi newslettera.');
      var successTrigger=submit;
      if(newsletterSignupDialog&&newsletterSignupDialog.contains(form)){
        successTrigger=newsletterSignupLastTrigger||submit;
        closeNewsletterSignup();
      }
      await openNewsletterSuccess(successTrigger,body.state);
    }catch(error){
      setFooterNewsletterStatus(form,error&&(error.name==='AbortError'||error instanceof TypeError)?'Nie możemy potwierdzić wyniku. Zgłoszenie mogło zostać przyjęte. Sprawdź skrzynkę i nie ponawiaj od razu.':error&&error.message?error.message:'Nie udało się potwierdzić operacji.','error');
      var emailCodes=['INVALID_EMAIL','EMAIL_DOMAIN_NO_MX','EMAIL_DOMAIN_TYPO','DISPOSABLE_EMAIL','ADMIN_EMAIL_NOT_ALLOWED'];
      if(error&&emailCodes.indexOf(error.code)!==-1)email.focus();
      else submit.focus();
    }finally{
      window.clearTimeout(timer);
      form.dataset.newsletterSending='0';
      submit.disabled=false;
      submit.textContent=originalText;
    }
  }

  // The delegated click handler loads the classic modal on demand. The dedicated
  // search page owns its own script tags and authentication gate.
  if(!document.body.classList.contains('homepage-premium-max') &&
     document.documentElement.dataset.globalMobile!=='pending')loadPortalSearch();
  // F-03: activate only when the live API itself proves readiness. No stale
  // /health, local storage, or client-only toggle may authorize a POST.
  let readiness;
  function checkNewsletterOnce(){
    return readiness ||= enableNewsletterFormsOnlyWhenReady();
  }
  async function enableNewsletterFormsOnlyWhenReady(){
    if(NEWSLETTER_PUBLIC_INTAKE_ENABLED)return; // Interactive E2E fixture.
    try{
      var abort=new AbortController(), timer=window.setTimeout(function(){abort.abort();},5000), response;
      try{response=await fetch('https://gracz-contact-api.onrender.com/newsletter/ready',{method:'GET',credentials:'omit',mode:'cors',cache:'no-store',redirect:'error',signal:abort.signal});}
      finally{window.clearTimeout(timer);}
      if(response.status!==200)return;
      var ready=await response.json();
      if(!ready||ready.ready!==true||ready.intakePaused!==false||ready.schemaReady!==true||ready.configured!==true)return;
      NEWSLETTER_PUBLIC_INTAKE_ENABLED=true;
      document.querySelectorAll('form[data-newsletter].footer-newsletter-live').forEach(function(form){
        var email=form.querySelector('input[type="email"]'),submit=form.querySelector('button[type="submit"]'),consent=form.querySelector('input[name="consent"]');
        if(email)email.disabled=false;
        if(submit)submit.disabled=false;
        if(consent)consent.disabled=false;
        setFooterNewsletterStatus(form,'');
      });
      // The contact form still uses the HELD legacy manager. Only the footer
      // uses the dedicated new-only endpoint until contact opt-in is migrated.
      if(ready.newOnly!==true)NEWSLETTER_CONTACT_OPTIN_ENABLED=true;
      if(dialog && NEWSLETTER_CONTACT_OPTIN_ENABLED){
        var opt=dialog.querySelector('.contact-form__newsletter'),check=dialog.querySelector('[name="newsletter"]');
        if(opt){opt.hidden=false;opt.style.display='';opt.removeAttribute('aria-hidden');}
        if(check)check.disabled=false;
      }
    }catch(_){/* Fail closed: retain disabled opt-in on errors. */}
  }
  // The direct mobile shadow homepage has no newsletter form or trigger.
  // Initialize the legacy UI and prove backend readiness only when it is active.
  function initializeClassicNewsletter(){
    initHeaderNewsletterTriggers();
    initFooterNewsletters();
    checkNewsletterOnce();
  }
  if(document.body.classList.contains('homepage-premium-max') &&
    typeof window.graczWhenClassicHome === 'function'){
    window.graczWhenClassicHome(initializeClassicNewsletter);
  }else if(document.documentElement.dataset.globalMobile==='pending' &&
           document.querySelector('[data-global-footer]') &&
           Array.from(document.querySelectorAll('form[data-newsletter]')).every(f=>f.closest('footer'))){
    // Disable and guard even the invisible legacy form immediately. Only the
    // stylesheet and readiness request can wait for a visible surface.
    initFooterNewsletters();
    const phone=matchMedia('(max-width: 680px), (min-width: 560px) and (max-width: 1100px) and (max-height: 600px) and (orientation: landscape) and (pointer: coarse)');
    const observer=new MutationObserver(resumeNewsletter);
    function resumeNewsletter(){
      if(phone.matches && document.documentElement.dataset.globalMobile!=='fallback')return;
      observer.disconnect();
      phone.removeEventListener('change',resumeNewsletter);
      if(document.querySelector('footer form[data-newsletter]'))ensureFooterNewsletterStyles();
      initializeClassicNewsletter();
    }
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-global-mobile']});
    phone.addEventListener('change',resumeNewsletter);
    resumeNewsletter();
  }else{
    initializeClassicNewsletter();
  }

  document.addEventListener('submit',function(event){
    var form=event.target&&event.target.matches&&event.target.matches('form[data-newsletter]')?event.target:null;
    if(!form||!form.classList.contains('footer-newsletter-live'))return;
    event.preventDefault();
    event.stopImmediatePropagation();
    submitFooterNewsletter(form);
  },true);

  document.addEventListener('click',function(event){
    var newsletterTrigger=event.target.closest('[data-newsletter-open]');
    if(newsletterTrigger){
      event.preventDefault();
      event.stopImmediatePropagation();
      openNewsletterSignup(newsletterTrigger);
      return;
    }
    var accountTrigger=event.target.closest('[data-modal="login"],[data-modal="register"]');
    if(accountTrigger){
      event.preventDefault();
      event.stopImmediatePropagation();
      openAccountAccess(accountTrigger.getAttribute('data-modal'),accountTrigger);
      return;
    }

    var search=event.target.closest('[data-modal="search"],[data-gracz-search]');
    if(search&&!window.GraczSearch){
      event.preventDefault();
      event.stopImmediatePropagation();
      loadPortalSearch();
      var attempts=0;
      var timer=window.setInterval(function(){
        attempts++;
        if(window.GraczSearch){
          window.clearInterval(timer);
          window.GraczSearch.open(search,search.getAttribute('data-search-preset')||'');
        }else if(attempts>=40){
          window.clearInterval(timer);
          window.location.assign('/szukaj/');
        }
      },50);
      return;
    }

    var privacy=event.target.closest('[data-modal="privacy"]');
    if(privacy){
      event.preventDefault();
      event.stopImmediatePropagation();
      window.location.assign('/polityka-prywatnosci/');
      return;
    }
    var terms=event.target.closest('[data-modal="terms"]');
    if(terms){
      event.preventDefault();
      event.stopImmediatePropagation();
      window.location.assign('/regulamin/');
      return;
    }
    var contact=event.target.closest('[data-modal="contact"]');
    if(contact){
      event.preventDefault();
      event.stopImmediatePropagation();
      openContact(contact);
    }
  },true);
})();