(() => {
  'use strict';
  const form=document.getElementById('contact-form');
  const submit=document.getElementById('contact-submit');
  const label=submit.querySelector('span');
  const status=document.getElementById('contact-status');
  const count=document.getElementById('contact-count');
  const fields=form.elements;
  const fieldset=form.querySelector('fieldset');
  let startedAt=Date.now(), busy=false, previousPayload='', requestKey='';
  const updateCount=()=>{count.textContent=fields.message.value.length+' / 4000';};
  const show=(message,state='')=>{status.textContent=message;status.dataset.state=state;};
  const newKey=()=>crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');
  fields.message.addEventListener('input',updateCount);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(busy||!form.reportValidity())return;
    const payload={
      name:fields.name.value.trim(),email:fields.email.value.trim(),
      category:fields.category.value,subject:fields.subject.value.trim(),
      message:fields.message.value.trim(),website:fields.website.value.trim(),
      acknowledgement:fields.acknowledgement.checked,newsletter:false,
      page:location.origin+location.pathname,startedAt
    };
    if(payload.name.length<2||payload.subject.length<3||payload.message.length<10){
      show('Uzupełnij imię, temat i wiadomość, nie licząc pustych znaków.','error');
      return;
    }
    const fingerprint=JSON.stringify({...payload,startedAt:0});
    if(fingerprint!==previousPayload||!requestKey){requestKey=newKey();previousPayload=fingerprint;}
    busy=true;submit.disabled=true;fieldset.disabled=true;form.setAttribute('aria-busy','true');
    label.textContent='Wysyłanie…';show('Wysyłamy Twoje zgłoszenie.');
    try{
      const response=await fetch('https://gracz-contact-api.onrender.com/contact',{
        method:'POST',mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',
        headers:{'content-type':'application/json','x-idempotency-key':requestKey},
        body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)
      });
      const result=await response.json().catch(()=>null);
      if(!response.ok||result?.ok!==true){
        const message=typeof result?.error?.message==='string'?result.error.message:'Nie udało się wysłać wiadomości. Spróbuj ponownie lub napisz bezpośrednio na adres e-mail poniżej.';
        if(result?.error?.code==='FORM_EXPIRED')startedAt=Date.now();
        show(message,'error');
        return;
      }
      form.reset();updateCount();startedAt=Date.now();previousPayload='';requestKey='';
      show('Dziękujemy! Twoja wiadomość została przyjęta do wysyłki do administratora. Odpowiedź otrzymasz na podany e-mail.','success');
    }catch{
      show('Nie udało się potwierdzić wysyłki. Twoje dane pozostały w formularzu. Spróbuj ponownie lub skorzystaj z kontaktu e-mail.','error');
    }finally{
      busy=false;submit.disabled=false;fieldset.disabled=false;form.removeAttribute('aria-busy');label.textContent='Wyślij wiadomość';
    }
  });
  submit.disabled=false;
})();
