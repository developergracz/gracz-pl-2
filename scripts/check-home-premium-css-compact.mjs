// Deterministic, order-preserving compaction of the approved homepage stylesheet.
// Never change selectors, declarations, cascade order or strings. Fail closed if stale.
import fs from "node:fs";
import assert from "node:assert/strict";
import {runInNewContext} from "node:vm";
import {mobileCss} from "./build-home-mobile-css.mjs";

function verifyClassicMarkup(source, mobile) {
  const writes=[];
  const matchMedia=()=>({matches:mobile,addEventListener(){}});
  const document={documentElement:{dataset:{},hasAttribute(){return false;}},write(markup){writes.push(markup);}};
  const window={matchMedia};
  const HTMLTemplateElement={prototype:{shadowRootMode:"open"}};
  const MutationObserver=class{observe(){}};
  runInNewContext(source,{window,document,matchMedia,HTMLTemplateElement,MutationObserver,location:{pathname:"/"}});
  const markup=writes.join("");
  const names=[...markup.matchAll(/<script src="\/assets\/([^"?]+)\?[^"]+" defer><\/script>/g)].map(m=>m[1]);
  assert.deepEqual(names,mobile?[]:["home.js","newsletter-interactive-r30-loader.js","home-owner-next-rotator-20261122.js"],
    "R11: parser-written classic scripts must have valid closing tags, in order, and be absent on mobile");
}

export function compact(css) {
  let out="",quote=null,escaped=false,pendingSpace=false;
  for(let i=0;i<css.length;i++){
    const c=css[i],n=css[i+1];
    if(quote!==null){
      out+=c;
      if(escaped)escaped=false;
      else if(c==="\\")escaped=true;
      else if(c===quote)quote=null;
      continue;
    }
    if(c==="/"&&n==="*"){
      const preserve=css[i+2]==="!",start=i;
      i+=2;
      while(i<css.length && !(css[i]==="*"&&css[i+1]==="/"))i++;
      if(i>=css.length)throw Error("CSS comment unclosed");
      if(preserve){
        if(pendingSpace&&out&&!"{;}, ".includes(out.at(-1)))out+=" ";
        out+=css.slice(start,i+2);
      }
      i++;pendingSpace=false;continue;
    }
    if(c==="'"||c==='"'){
      if(pendingSpace&&out&&!"{;}, ".includes(out.at(-1)))out+=" ";
      pendingSpace=false;out+=c;quote=c;continue;
    }
    if(c==="\\"){
      if(pendingSpace&&out&&!"{;}, ".includes(out.at(-1)))out+=" ";
      pendingSpace=false;out+=c;
      if(n){out+=n;i++;}
      continue;
    }
    if(/\s/.test(c)){pendingSpace=true;continue;}
    if(pendingSpace&&out&&!"{;}, ".includes(out.at(-1))&&!"{;}, ".includes(c))out+=" ";
    pendingSpace=false;out+=c;
  }
  if(quote!==null)throw Error("CSS string unclosed");
  return out.trim()+"\n";
}
if(process.argv[1]?.endsWith("check-home-premium-css-compact.mjs")){
  const src=fs.readFileSync("maintenance-site/assets/home-premium-max.css","utf8");
  const min=fs.readFileSync("maintenance-site/assets/home-premium-max.min.css","utf8");
  const html=fs.readFileSync("maintenance-site/index.html","utf8");
  assert.equal(min,compact(src),"Compact stylesheet must be a deterministic reduction of the approved source");
  assert.ok(min.length<=src.length*.95,"Minified CSS must have a meaningful size reduction");
  // The homepage's CSS is now a deterministic, order-preserving single bundle.
  const files=[
    "cookie-consent.css","home.css","home-premium-max.min.css",
    "global-header-r1.css","home-reference-r4.css","hero-owner-exact.css",
    "home-reference-r5-precision.css","home-r5-final-alignment.css",
    "home-community-fullmax-r1.css","home-lower-reference-r6.css"
  ];
  const assembled=files.map(f=>fs.readFileSync("maintenance-site/assets/"+f,"utf8")).join("\n");
  const bundle=fs.readFileSync("maintenance-site/assets/home-lcp-bundle-r1.css","utf8");
  assert.equal(bundle,compact(assembled),"LCP CSS bundle must exactly preserve the approved cascade");
  // One fallback bundle plus the approved new hero's render-blocking override.
  // Both links remain available to no-JS visitors.
  const stylesheetTags=[...html.split("</head>",1)[0].matchAll(/<link rel="stylesheet" href="([^"]+)"/g)];
  // The R4 canvas sheet is the sole additional render-blocking asset.
  assert.equal(stylesheetTags.length,3,"Only the early canvas, original fallback and approved hero stylesheet are permitted");
  assert.equal(stylesheetTags[0][1],"/assets/home-first-canvas-r4.css?v=r7",
    "The early mobile canvas must precede the legacy stylesheets");
  const canvas=fs.readFileSync("maintenance-site/assets/home-first-canvas-r4.css","utf8");
  assert.ok(Buffer.byteLength(canvas)<=1024 && !/@import\b|url\s*\(/i.test(canvas),
    "Early canvas CSS must stay under 1 KiB and have no external dependencies");
  assert.ok(canvas.includes("background: #f1f4f2 !important") &&
    canvas.includes("html:not([data-classic-home]) body.homepage-premium-max") &&
    canvas.includes("color-scheme: light"),
    "Early canvas must override legacy dark mobile background");
  assert.ok(html.indexOf('content="light"') < html.indexOf('src="/assets/direct-home.js?') &&
    html.includes('<meta name="color-scheme" content="light">'),
    "Light canvas hint must precede blocking homepage scripts");
  assert.ok(html.includes('<noscript><link rel="stylesheet" href="/assets/home-owner-next-approved-20261122.css?v=direct-mobile-r3"></noscript>'),
    "No-JS visitors must retain the approved hero stylesheet");
  assert.ok(canvas.includes("#next-mobile-home { display: none; }") &&
    canvas.includes("visibility: hidden") && canvas.includes("body > :not(#next-mobile-home, .gcc-overlay, .gcc-inline-settings)"),
    "Early canvas must isolate the two homepage views without the classic override");
  assert.ok(html.includes('<link rel="preload" href="/assets/home-direct-mobile-shell-r5.css?v=r5" as="style"') &&
    html.includes('<link rel="preload" href="/assets/home-css-viewport.js?v=mobile-r11a2" as="script">') &&
    html.includes('<script src="/assets/direct-home.js?v=mobile-r10b" defer></script>'),
    "Mobile shell must be discovered early and mobile initializer must not block parsing");
  assert.ok(html.includes('<noscript><link rel="stylesheet" href="/assets/home-lcp-bundle-r1.css?v=css-lcp-20261106-unused-css-prune-r1"></noscript>'),
    "No-JS users must receive approved full stylesheet");
  assert.ok(html.includes('<script src="/assets/home-css-viewport.js?v=mobile-r11a2"></script>'),
    "Parser-early single stylesheet selector required");
  const selector=fs.readFileSync("maintenance-site/assets/home-css-viewport.js","utf8");
  verifyClassicMarkup(selector,false);
  verifyClassicMarkup(selector,true);
  assert.ok(selector.includes('matchMedia("(max-width:680px)")') &&
    selector.includes('/assets/home-lcp-bundle-r1-mobile.css?v=20261106-mobile-v1') &&
    selector.includes('/assets/home-lcp-bundle-r1.css?v=css-lcp-20261106-unused-css-prune-r1'),
    "Selector must request only one of the two approved files");
  assert.ok(selector.includes("document.write(") && selector.includes("data-home-css-viewport"),
    "Parser-early stylesheet must be render blocking, avoiding first-paint CLS");
  assert.ok(selector.includes("selected === fastHref") && selector.includes("ownerMarkup") && selector.includes("Promise.all([bundleReady, ensureOwnerStyles()])"),
    "Classic stylesheet is required for classic rendering and fallback, not direct mobile");
  assert.ok(selector.includes("if (!supportsDirect) document.documentElement.dataset.classicHome") && selector.includes("window.graczWhenClassicHome"),
    "Classic marker must be parser-early and hidden classic scripts must have a resume guard");
  for (const name of ["home.js","newsletter-interactive-r30-loader.js","home-owner-next-rotator-20261122.js"]) {
    assert.ok(!html.includes('<script src="/assets/'+name+'?') && selector.includes('/assets/'+name+'?'),
      "R11: classic-only script must be requested exclusively by the classic selector: "+name);
  }
  const shell=fs.readFileSync("maintenance-site/assets/home-direct-mobile-shell-r5.css","utf8");
  const consent=fs.readFileSync("maintenance-site/assets/cookie-consent.css","utf8");
  assert.ok(shell.includes(consent),"Direct mobile shell must preserve the complete consent stylesheet");
  assert.ok(Buffer.byteLength(shell)<10*1024 && !/@import\b/i.test(shell),
    "Mobile shell must be smaller than 10 KiB and have no imported styles");
  assert.ok(selector.includes('/assets/home-direct-mobile-shell-r5.css?v=r5') &&
    selector.includes('location.pathname === "/"') && selector.includes('shadowRootMode'),
    "Direct mobile CSS selection must preserve explicit classic and unsupported-browser fallback");
  const mobileSource=fs.readFileSync("maintenance-site/assets/next-mobile-home/home.css","utf8");
  const mobileCompact=fs.readFileSync("maintenance-site/assets/next-mobile-home/home.min.css","utf8");
  assert.equal(mobileCompact,compact(mobileSource),"Scoped mobile CSS must preserve the approved source and cascade");
  assert.ok(mobileCompact.length<mobileSource.length*.9,"Scoped mobile CSS must save at least 10% uncompressed");
  assert.equal(html.split("/assets/next-mobile-home/home.min.css?v=critical-r9").length-1,2,
    "Preload and declarative shadow stylesheet must use the exact same compact resource");
  for (const font of ["opensans-latin.woff2","opensans-latin-ext.woff2"]) {
    assert.ok(!html.includes('rel="preload" href="/assets/fonts/'+font+'"'),
      "R10: Open Sans must load on demand, not compete with first-paint styles");
    assert.ok(shell.includes('/assets/fonts/'+font),
      "R10: preserve the existing Open Sans font face and source");
  }
  assert.ok(html.indexOf('href="/assets/next-mobile-home/home.min.css?')<html.indexOf('<title>'),
    "Discover mobile critical resources before SEO metadata");
  const mobile=fs.readFileSync("maintenance-site/assets/home-lcp-bundle-r1-mobile.css","utf8");
  assert.equal(mobile,mobileCss(bundle).css,"Mobile stylesheet must preserve approved rule order");
  assert.ok(mobile.length<bundle.length*.80,"Mobile CSS must save at least 20%");
  assert.ok(!/<link rel="preload" href="\/assets\/gracz-hero-gomoku-[^"]+\.webp"/.test(html),
    "Do not preload obsolete large hero images");
  assert.ok(html.includes('data-owner-slide="warcaby"') &&
    html.includes('data-owner-slide="szachy"') &&
    html.includes('data-owner-slide="gomoku"') &&
    html.includes('data-owner-slide="soon"'),
    "Approved four-stage hero must be present");
  assert.ok(html.includes('class="r4-hero-description"'),"Keep semantic hero copy");
  console.log(JSON.stringify({state:"PASS",sourceBytes:src.length,compactBytes:min.length}));
}
