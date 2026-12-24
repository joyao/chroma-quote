/**
 * Builds a self-contained browser bookmarklet that reads the currently open
 * MakerWorld page (URL, title, og:image cover preview, sliced weight, and print time)
 * directly from the user's own browser tab and opens ChromaQuote pre-filled.
 */
export function buildMakerWorldBookmarklet(appBaseUrl: string): string {
  const safeBase = appBaseUrl.split('?')[0].split('#')[0];
  const code = `(function(){
    var u=location.href;
    if(!/makerworld\\.com/i.test(location.hostname)){alert('Please open a MakerWorld model page first.');return;}
    var meta=function(k){var el=document.querySelector('meta[property="'+k+'"],meta[name="'+k+'"]');return el?el.content:'';};
    var h1=document.querySelector('h1');
    var title=(h1&&h1.textContent?h1.textContent.trim():'')||meta('og:title').replace(/\\s*[-|]\\s*MakerWorld.*$/i,'')||document.title;
    var img=meta('og:image');
    var txt=(document.body&&document.body.innerText)||'';
    var g=0;
    var gm=txt.match(/(\\d+(?:\\.\\d+)?)\\s*(?:g|克)(?:\\b|\\s|$)/i);
    if(gm)g=parseFloat(gm[1]);
    var mins=0;
    var hm=txt.match(/(\\d+(?:\\.\\d+)?)\\s*(?:h|hr|hrs|小時)\\s*(?:(\\d+)\\s*(?:m|min|分))?/i);
    if(hm){mins=Math.round(parseFloat(hm[1])*60+(hm[2]?parseInt(hm[2],10):0));}
    else{var mm=txt.match(/(\\d+)\\s*(?:min|mins|分鐘)/i);if(mm)mins=parseInt(mm[1],10);}
    var q=new URLSearchParams();
    q.set('mw',u);
    if(title)q.set('title',title.slice(0,120));
    if(g>0)q.set('g',String(Math.round(g*10)/10));
    if(mins>0)q.set('m',String(mins));
    if(img&&/^https?:\\/\\//i.test(img))q.set('img',img);
    window.open(${JSON.stringify(safeBase)}+'?'+q.toString(),'_blank');
  })();`
    .replace(/\n\s*/g, ' ')
    .trim();

  return `javascript:${code}`;
}

export function buildShareableMakerWorldQuoteUrl(params: {
  baseUrl: string;
  mwUrl: string;
  title?: string;
  weightGrams: number;
  totalMinutes: number;
  coverImage?: string;
}): string {
  const safeBase = params.baseUrl.split('?')[0].split('#')[0];
  const q = new URLSearchParams();
  q.set('mw', params.mwUrl);
  if (params.title) q.set('title', params.title.slice(0, 120));
  if (params.weightGrams > 0) q.set('g', String(params.weightGrams));
  if (params.totalMinutes > 0) q.set('m', String(Math.round(params.totalMinutes)));
  if (params.coverImage && /^https?:\/\//i.test(params.coverImage)) {
    q.set('img', params.coverImage);
  }
  return `${safeBase}?${q.toString()}`;
}
