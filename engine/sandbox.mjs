// Khoá engine khi dựng cảnh do AI viết (THIET-KE gói mẫu, luật L1–L4).
//  - restrictMode(): cờ LUMREELS_RESTRICT = all | community | off (mặc định xem DEFAULT_RESTRICT).
//  - assertJail(): khi có LUMREELS_JAIL (runClaude đặt cho tiến trình Claude), thư mục cảnh và file ra của
//    preview/render phải nằm trong jail, sai thì thoát mã 2 (L3).
//  - withCsp(): chèn <meta CSP> + script chặn điều hướng/popup vào index.html trong lúc HyperFrames chạy,
//    xong trả lại nguyên bản + mtime (L4). Đây là lớp chặn Internet công khai.
//  - offlineEnv(): bật mạng hạn chế của HyperFrames: Chromium không tới được địa chỉ nội bộ (127.0.0.1 cổng khác,
//    LAN). KHÔNG chặn được Internet công khai qua http (ĐÃ THỬ, packs/test/t3-network.mjs).
import fs from 'node:fs';
import path from 'node:path';

/** Mặc định khi không đặt LUMREELS_RESTRICT. Đổi sau khi chạy 3 job đối chứng (THIET-KE §7, §9). */
export const DEFAULT_RESTRICT = 'all';
export const RESTRICT_MODES = ['all', 'community', 'off'];

/** 'all' (mọi mẫu chạy khoá) | 'community' (chỉ mẫu không phải gốc) | 'off' (như cũ, không khoá). */
export function restrictMode(env = process.env) {
  const v = String(env.LUMREELS_RESTRICT ?? '').trim().toLowerCase();
  return RESTRICT_MODES.includes(v) ? v : DEFAULT_RESTRICT;
}
/** Job của mẫu nguồn `source` ('builtin' | 'local' | 'pack') có chạy khoá không. Mẫu không phải gốc: luôn khoá, kể cả cờ = off. */
export function isRestrictedSource(source = 'builtin', env = process.env) {
  if (source !== 'builtin') return true;
  return restrictMode(env) === 'all';
}
/** CSP + Chromium không mạng có bật không: luôn bật, trừ khi cờ = off và cảnh không thuộc job chạy khoá. */
export function lockEngine(restricted = false, env = process.env) {
  return !!restricted || restrictMode(env) !== 'off';
}

export const CSP = "default-src 'self' 'unsafe-inline' data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; worker-src 'none'";
// CSP không chặn điều hướng (location=, window.open) và HyperFrames không khoá được Chromium khỏi Internet công khai
// (đã thử: PRODUCER_RESTRICT_PAGE_NETWORK chỉ chặn địa chỉ nội bộ; ảnh http công khai vẫn tải được) → thêm script chặn
// điều hướng bằng Navigation API + vô hiệu window.open, chạy TRƯỚC mọi script của cảnh.
//
// iframe about:blank có window.open riêng (frames[0].open) và <a target=_blank> mở cửa sổ mới không có script chặn →
// mọi đường đưa phần tử vào cây DOM đều đi qua bộ lọc:
//  - createElement/createElementNS('iframe'|'frame'|'object'|'embed'|'base'|'form'|…) ra <div>;
//  - innerHTML / outerHTML / insertAdjacentHTML / setHTMLUnsafe / document.write / execCommand('insertHTML'):
//    dựng trên 1 phần tử TÁCH RỜI cùng loại (iframe chưa nối vào tài liệu thì không có cửa sổ, không chạy onload),
//    gỡ thẻ cấm, rồi mới chuyển nút sang chỗ thật;
//  - appendChild / insertBefore / replaceChild / append / prepend / before / after / replaceWith / replaceChildren /
//    insertAdjacentElement / Range.insertNode / surroundContents: lọc nút (và cây con) trước khi chèn;
//  - DOMParser / createContextualFragment / cloneNode / importNode / adoptNode / XSLT: lọc kết quả;
//  - <a>/<area>: bỏ thuộc tính target (lúc chèn và ngay lúc click, kể cả phần tử tách rời) → điều hướng chỉ còn trong
//    cửa sổ này, bị Navigation API chặn; form.submit/requestSubmit vô hiệu; document.open 3 đối số (= window.open) trả null;
//  - MutationObserver gỡ thêm lần nữa (lưới cuối, cho thẻ có sẵn trong HTML tĩnh).
// Hàm dưới đây được chèn nguyên văn (toString) vào trang cảnh, không dùng biến ngoài.
function lumreelsGuard() {
  var W = window, D = Document.prototype, E = Element.prototype, N = Node.prototype, F = DocumentFragment.prototype;
  var dp = Object.defineProperty, gd = Object.getOwnPropertyDescriptor;
  var lock = function (o, k, v) { try { dp(o, k, { value: v, writable: false, configurable: false }); } catch (_) { /* bỏ qua */ } };
  var HTML = 'http://www.w3.org/1999/xhtml';
  var BAD_TAG = /^(i?frame|frameset|object|embed|portal|fencedframe|base|form)$/i;
  var DROP = 'iframe,frame,frameset,object,embed,portal,fencedframe,base,form,meta[http-equiv],script[type=speculationrules],'
    + 'link[rel~=prefetch],link[rel~=prerender],link[rel~=dns-prefetch],link[rel~=preconnect]';
  var LINK = 'a,area';
  var RISKY = /<(?:i?frame|frameset|object|embed|portal|fencedframe|base|form|a|area|meta|link|script)[\s/>]/i;
  // giữ bản gốc: cảnh viết sau có ghi đè prototype cũng không lừa được bộ lọc
  var nodeType = gd(N, 'nodeType').get, parentNode = gd(N, 'parentNode').get, firstChild = gd(N, 'firstChild').get;
  var nextSibling = gd(N, 'nextSibling').get, localName = gd(E, 'localName').get, nsURI = gd(E, 'namespaceURI').get;
  var appendChild = N.appendChild, insertBefore = N.insertBefore, replaceChild = N.replaceChild, removeChild = N.removeChild;
  var cloneNode = N.cloneNode, matches = E.matches, removeAttr = E.removeAttribute, addEv = EventTarget.prototype.addEventListener;
  var qsaE = E.querySelectorAll, qsaF = F.querySelectorAll, qsaD = D.querySelectorAll;
  var createElement = D.createElement, createElementNS = D.createElementNS, createComment = D.createComment;
  var createFragment = D.createDocumentFragment;
  var ih = gd(E, 'innerHTML');
  var armed = new WeakSet();
  var unTarget = function () { try { removeAttr.call(this, 'target'); } catch (_) { /* bỏ qua */ } };
  function arm(a) {
    unTarget.call(a);
    if (!armed.has(a)) { armed.add(a); addEv.call(a, 'click', unTarget, true); }
  }
  function qsa(root, sel) {
    var k = nodeType.call(root);
    return k === 1 ? qsaE.call(root, sel) : k === 11 ? qsaF.call(root, sel) : k === 9 ? qsaD.call(root, sel) : [];
  }
  function clean(root) {
    var l = qsa(root, DROP), i, p;
    for (i = 0; i < l.length; i++) { p = parentNode.call(l[i]); if (p) removeChild.call(p, l[i]); }
    l = qsa(root, LINK);
    for (i = 0; i < l.length; i++) arm(l[i]);
    return root;
  }
  /** Nút sắp chèn: thẻ cấm → chú thích rỗng; còn lại gỡ thẻ cấm trong cây con. */
  function scrub(n) {
    if (!n || (typeof n !== 'object' && typeof n !== 'function')) return n;
    var k;
    try { k = nodeType.call(n); } catch (_) { return n; }
    if (k === 1) {
      if (matches.call(n, DROP)) return createComment.call(document, 'lumreels: bỏ thẻ bị chặn');
      if (matches.call(n, LINK)) arm(n);
      clean(n);
    } else if (k === 11 || k === 9) clean(n);
    return n;
  }
  /** Phần tử tách rời cùng loại với ngữ cảnh (để trình duyệt phân tích HTML đúng như ở chỗ thật). */
  function ctx(el) {
    var name = 'div', ns = HTML;
    try {
      if (el && nodeType.call(el) === 1) { name = localName.call(el); ns = nsURI.call(el) || HTML; }
      if (name.indexOf('-') >= 0 || BAD_TAG.test(name) || name === 'template') { name = 'div'; ns = HTML; }
    } catch (_) { name = 'div'; ns = HTML; }
    return createElementNS.call(document, ns, name);
  }
  function parsed(context, html) {
    var c = ctx(context);
    ih.set.call(c, html);
    clean(c);
    var f = createFragment.call(document), x;
    while ((x = firstChild.call(c))) appendChild.call(f, x);
    return f;
  }
  var isTemplate = function (el) { try { return localName.call(el) === 'template' && nsURI.call(el) === HTML; } catch (_) { return false; } };

  // ---- điều hướng + popup ----
  try { navigation.addEventListener('navigate', function (e) { if (e.cancelable && !e.hashChange) e.preventDefault(); }); } catch (_) { /* bỏ qua */ }
  lock(W, 'open', function () { return null; });
  try { dp(HTMLIFrameElement.prototype, 'contentWindow', { get: function () { return null; }, configurable: false }); } catch (_) { /* bỏ qua */ }
  try { dp(HTMLIFrameElement.prototype, 'contentDocument', { get: function () { return null; }, configurable: false }); } catch (_) { /* bỏ qua */ }
  try { lock(HTMLFormElement.prototype, 'submit', function () {}); lock(HTMLFormElement.prototype, 'requestSubmit', function () {}); } catch (_) { /* bỏ qua */ }
  addEv.call(W, 'click', function (e) {
    var p = e.composedPath ? e.composedPath() : [];
    for (var i = 0; i < p.length; i++) if (p[i] && p[i].nodeType === 1 && (p[i].localName === 'a' || p[i].localName === 'area')) arm(p[i]);
  }, true);
  addEv.call(W, 'submit', function (e) { e.preventDefault(); }, true);

  // ---- tạo phần tử ----
  lock(D, 'createElement', function (n, o) {
    var el = createElement.call(this, BAD_TAG.test(String(n)) ? 'div' : n, o);
    if (matches.call(el, LINK)) arm(el);
    return el;
  });
  lock(D, 'createElementNS', function (ns, q, o) {
    var local = String(q).split(':').pop();
    var el = BAD_TAG.test(local) ? createElementNS.call(this, HTML, 'div') : createElementNS.call(this, ns, q, o);
    if (matches.call(el, LINK)) arm(el);
    return el;
  });

  // ---- chuỗi HTML ----
  var setInner = function (v) {
    var s = String(v);
    if (!RISKY.test(s) || isTemplate(this)) return ih.set.call(this, s);
    var f = parsed(this, s);
    ih.set.call(this, '');
    appendChild.call(this, f);
  };
  try { dp(E, 'innerHTML', { get: ih.get, set: setInner, configurable: false }); } catch (_) { /* bỏ qua */ }
  try {
    var sih = gd(ShadowRoot.prototype, 'innerHTML');
    if (sih) {
      dp(ShadowRoot.prototype, 'innerHTML', {
        get: sih.get, configurable: false,
        set: function (v) { var s = String(v); if (!RISKY.test(s)) return sih.set.call(this, s); var f = parsed(this.host, s); sih.set.call(this, ''); appendChild.call(this, f); },
      });
    }
  } catch (_) { /* bỏ qua */ }
  try {
    var oh = gd(E, 'outerHTML');
    dp(E, 'outerHTML', {
      get: oh.get, configurable: false,
      set: function (v) {
        var s = String(v), p = parentNode.call(this);
        if (!RISKY.test(s) || !p || nodeType.call(p) === 9) return oh.set.call(this, s);
        replaceChild.call(p, parsed(nodeType.call(p) === 1 ? p : null, s), this);
      },
    });
  } catch (_) { /* bỏ qua */ }
  var iah = E.insertAdjacentHTML;
  lock(E, 'insertAdjacentHTML', function (pos, v) {
    var s = String(v), w = String(pos).toLowerCase(), p = parentNode.call(this);
    if (!RISKY.test(s)) return iah.call(this, pos, s);
    if (w === 'afterbegin') return insertBefore.call(this, parsed(this, s), firstChild.call(this));
    if (w === 'beforeend') return appendChild.call(this, parsed(this, s));
    if ((w === 'beforebegin' || w === 'afterend') && p && nodeType.call(p) !== 9) {
      return insertBefore.call(p, parsed(nodeType.call(p) === 1 ? p : null, s), w === 'beforebegin' ? this : nextSibling.call(this));
    }
    return iah.call(this, pos, s); // vị trí sai / không có cha: để bản gốc báo lỗi
  });
  // setHTMLUnsafe / parseHTMLUnsafe dựng được shadow root khai báo (querySelectorAll không soi vào) → đi đường innerHTML
  if (E.setHTMLUnsafe) lock(E, 'setHTMLUnsafe', function (v) { setInner.call(this, v); });
  try { if (ShadowRoot.prototype.setHTMLUnsafe) lock(ShadowRoot.prototype, 'setHTMLUnsafe', function (v) { this.innerHTML = v; }); } catch (_) { /* bỏ qua */ }
  if (Document.parseHTMLUnsafe) lock(Document, 'parseHTMLUnsafe', function (v) { return new DOMParser().parseFromString(String(v), 'text/html'); });
  var dw = D.write, dwl = D.writeln, dop = D.open, dex = D.execCommand;
  var safeHtml = function (s) { if (!RISKY.test(s)) return s; var c = ctx(null); ih.set.call(c, s); clean(c); return ih.get.call(c); };
  lock(D, 'write', function () { return dw.call(this, safeHtml(Array.prototype.join.call(arguments, ''))); });
  lock(D, 'writeln', function () { return dwl.call(this, safeHtml(Array.prototype.join.call(arguments, ''))); });
  lock(D, 'open', function () { return arguments.length > 2 ? null : dop.apply(this, arguments); });
  if (dex) lock(D, 'execCommand', function (cmd, ui, val) { return /^inserthtml$/i.test(String(cmd)) ? dex.call(this, 'insertText', ui, String(val)) : dex.apply(this, arguments); });

  // ---- chèn nút ----
  lock(N, 'appendChild', function (n) { var x = scrub(n); appendChild.call(this, x); return n; });
  lock(N, 'insertBefore', function (n, r) { var x = scrub(n); insertBefore.call(this, x, r); return n; });
  lock(N, 'replaceChild', function (n, o) { replaceChild.call(this, scrub(n), o); return o; });
  var wrapArgs = function (proto, names) {
    names.forEach(function (k) {
      var f = proto[k];
      if (typeof f === 'function') lock(proto, k, function () { return f.apply(this, Array.prototype.map.call(arguments, scrub)); });
    });
  };
  wrapArgs(E, ['append', 'prepend', 'before', 'after', 'replaceWith', 'replaceChildren']);
  wrapArgs(F, ['append', 'prepend', 'replaceChildren']);
  wrapArgs(D, ['append', 'prepend', 'replaceChildren']);
  wrapArgs(CharacterData.prototype, ['before', 'after', 'replaceWith']);
  try { wrapArgs(DocumentType.prototype, ['before', 'after', 'replaceWith']); } catch (_) { /* bỏ qua */ }
  var iae = E.insertAdjacentElement;
  lock(E, 'insertAdjacentElement', function (pos, el) { var x = scrub(el); return x === el ? iae.call(this, pos, el) : null; });
  var R = Range.prototype, rin = R.insertNode, rsc = R.surroundContents, rcc = R.cloneContents, rcf = R.createContextualFragment;
  lock(R, 'insertNode', function (n) { return rin.call(this, scrub(n)); });
  lock(R, 'surroundContents', function (n) { var x = scrub(n); return x === n ? rsc.call(this, n) : undefined; });
  lock(R, 'cloneContents', function () { return clean(rcc.call(this)); });
  lock(R, 'createContextualFragment', function (s) { return clean(rcf.call(this, s)); });

  // ---- nút từ nơi khác ----
  lock(N, 'cloneNode', function (deep) { return scrub(cloneNode.call(this, deep)); });
  var imp = D.importNode, adp = D.adoptNode;
  lock(D, 'importNode', function (n, deep) { return scrub(imp.call(this, n, deep)); });
  lock(D, 'adoptNode', function (n) { return scrub(adp.call(this, n)); });
  var pfs = DOMParser.prototype.parseFromString;
  lock(DOMParser.prototype, 'parseFromString', function (s, type) { return clean(pfs.call(this, s, type)); });
  try {
    var X = XSLTProcessor.prototype, xf = X.transformToFragment, xd = X.transformToDocument;
    lock(X, 'transformToFragment', function (a, b) { var r = xf.call(this, a, b); return r ? clean(r) : r; });
    lock(X, 'transformToDocument', function (a) { var r = xd.call(this, a); return r ? clean(r) : r; });
  } catch (_) { /* bỏ qua */ }

  // ---- lưới cuối: thẻ có sẵn trong HTML tĩnh / đường nào lọt ----
  try {
    new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) {
        var a = recs[i].addedNodes;
        for (var j = 0; j < a.length; j++) {
          var n = a[j];
          if (nodeType.call(n) !== 1) continue;
          if (matches.call(n, DROP)) { var p = parentNode.call(n); if (p) removeChild.call(p, n); } else { if (matches.call(n, LINK)) arm(n); clean(n); }
        }
        if (recs[i].type === 'attributes' && recs[i].target.nodeType === 1 && matches.call(recs[i].target, LINK)) arm(recs[i].target);
      }
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['target'] });
  } catch (_) { /* bỏ qua */ }
}
const GUARD = `(${lumreelsGuard.toString()})();`;
const CSP_TAG = `<meta http-equiv="Content-Security-Policy" content="${CSP}" data-lumreels-csp="1"><script data-lumreels-csp="1">${GUARD}</script>`;
const CSP_RE = /<meta[^>]*data-lumreels-csp="1"[^>]*><script data-lumreels-csp="1">[\s\S]*?<\/script>\s*/gi;

/**
 * Chèn thẻ CSP vào đầu tài liệu (ngay sau <!doctype>, trước mọi thẻ khác, kể cả script đặt trước <head>).
 * Trình duyệt áp mọi CSP cùng lúc (giao của các chính sách), nên cảnh tự thêm CSP lỏng hơn cũng không nới được.
 */
export function injectCsp(html) {
  const clean = html.replace(CSP_RE, '');
  const m = /^﻿?\s*<!doctype[^>]*>/i.exec(clean);
  if (m) return clean.slice(0, m[0].length) + '\n' + CSP_TAG + clean.slice(m[0].length);
  return CSP_TAG + '\n' + clean;
}

/** Chạy fn() trong lúc index.html của cảnh mang CSP; xong thì trả lại đúng byte + mtime cũ (Claude đang sửa file này). */
export async function withCsp(sceneDir, fn, on = true) {
  if (!on) return fn();
  const file = path.join(sceneDir, 'index.html');
  let orig = null;
  let st = null;
  try { orig = fs.readFileSync(file); st = fs.statSync(file); } catch { return fn(); }
  fs.writeFileSync(file, injectCsp(orig.toString('utf8')));
  try {
    return await fn();
  } finally {
    try { fs.writeFileSync(file, orig); fs.utimesSync(file, st.atime, st.mtime); } catch { /* bỏ qua */ }
  }
}

/** Biến môi trường cho HyperFrames để Chromium không ra mạng. on = lockEngine(restricted). */
export function offlineEnv(on = true) {
  if (!on) return {};
  return {
    PRODUCER_RESTRICT_PAGE_NETWORK: '1',
    // proxy ngược của HyperFrames chĩa vào cổng chết 9. ĐÃ THỬ (packs/test/t3): ảnh http lẫn https công khai VẪN tải được
    // (lệnh snapshot không đi qua proxy này) → lớp này chỉ chắc với địa chỉ nội bộ; chặn Internet công khai là việc của
    // CSP + script chặn (withCsp). Giữ biến này phòng khi bản HyperFrames sau tôn trọng nó.
    HYPERFRAMES_CAPTURE_PROXY: 'http://127.0.0.1:9',
  };
}

/** Mã thoát khi vi phạm jail (preview.mjs / render.mjs bắt lỗi này và process.exit(2)). */
export class JailError extends Error {
  constructor(msg) { super(msg); this.code = 'LUMREELS_JAIL'; }
}
function real(p) {
  // file chưa có (vd -o preview.jpg lần đầu): realpath thư mục cha gần nhất có thật + phần còn lại
  let cur = path.resolve(p);
  const rest = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(cur), ...rest.reverse()); } catch { /* chưa có */ }
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    rest.push(path.basename(cur));
    cur = up;
  }
}
function inside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}
/** Có LUMREELS_JAIL: mọi đường dẫn (thư mục cảnh, file ra) phải nằm trong jail sau realpath. Sai → JailError. */
export function assertJail(paths, env = process.env) {
  const jail = env.LUMREELS_JAIL;
  if (!jail) return;
  const j = real(jail);
  for (const p of paths.filter(Boolean)) {
    const r = real(p);
    if (!inside(r, j)) throw new JailError(`Đường dẫn ngoài thư mục job bị chặn: ${p}`);
  }
}

/** Biến môi trường mang bí mật: bỏ khỏi env của tiến trình Claude / HyperFrames (L2). */
export function stripSecrets(env = process.env, { keep = [] } = {}) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (/KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL/i.test(k) && !keep.includes(k)) continue;
    out[k] = v;
  }
  return out;
}
