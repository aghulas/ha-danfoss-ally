/**
 * @license
 * Copyright 2019 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
const t$3 = globalThis, e$3 = t$3.ShadowRoot && (void 0 === t$3.ShadyCSS || t$3.ShadyCSS.nativeShadow) && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype, s$2 = Symbol(), o$4 = /* @__PURE__ */ new WeakMap();
let n$3 = class n {
  constructor(t2, e2, o2) {
    if (this._$cssResult$ = true, o2 !== s$2) throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");
    this.cssText = t2, this.t = e2;
  }
  get styleSheet() {
    let t2 = this.o;
    const s2 = this.t;
    if (e$3 && void 0 === t2) {
      const e2 = void 0 !== s2 && 1 === s2.length;
      e2 && (t2 = o$4.get(s2)), void 0 === t2 && ((this.o = t2 = new CSSStyleSheet()).replaceSync(this.cssText), e2 && o$4.set(s2, t2));
    }
    return t2;
  }
  toString() {
    return this.cssText;
  }
};
const r$5 = (t2) => new n$3("string" == typeof t2 ? t2 : t2 + "", void 0, s$2), i$4 = (t2, ...e2) => {
  const o2 = 1 === t2.length ? t2[0] : e2.reduce((e3, s2, o3) => e3 + ((t3) => {
    if (true === t3._$cssResult$) return t3.cssText;
    if ("number" == typeof t3) return t3;
    throw Error("Value passed to 'css' function must be a 'css' function result: " + t3 + ". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.");
  })(s2) + t2[o3 + 1], t2[0]);
  return new n$3(o2, t2, s$2);
}, S$1 = (s2, o2) => {
  if (e$3) s2.adoptedStyleSheets = o2.map((t2) => t2 instanceof CSSStyleSheet ? t2 : t2.styleSheet);
  else for (const e2 of o2) {
    const o3 = document.createElement("style"), n3 = t$3.litNonce;
    void 0 !== n3 && o3.setAttribute("nonce", n3), o3.textContent = e2.cssText, s2.appendChild(o3);
  }
}, c$2 = e$3 ? (t2) => t2 : (t2) => t2 instanceof CSSStyleSheet ? ((t3) => {
  let e2 = "";
  for (const s2 of t3.cssRules) e2 += s2.cssText;
  return r$5(e2);
})(t2) : t2;
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
const { is: i$3, defineProperty: e$2, getOwnPropertyDescriptor: h$1, getOwnPropertyNames: r$4, getOwnPropertySymbols: o$3, getPrototypeOf: n$2 } = Object, a$1 = globalThis, c$1 = a$1.trustedTypes, l$2 = c$1 ? c$1.emptyScript : "", p$3 = a$1.reactiveElementPolyfillSupport, d$1 = (t2, s2) => t2, u$1 = { toAttribute(t2, s2) {
  switch (s2) {
    case Boolean:
      t2 = t2 ? l$2 : null;
      break;
    case Object:
    case Array:
      t2 = null == t2 ? t2 : JSON.stringify(t2);
  }
  return t2;
}, fromAttribute(t2, s2) {
  let i3 = t2;
  switch (s2) {
    case Boolean:
      i3 = null !== t2;
      break;
    case Number:
      i3 = null === t2 ? null : Number(t2);
      break;
    case Object:
    case Array:
      try {
        i3 = JSON.parse(t2);
      } catch (t3) {
        i3 = null;
      }
  }
  return i3;
} }, f$1 = (t2, s2) => !i$3(t2, s2), b$1 = { attribute: true, type: String, converter: u$1, reflect: false, useDefault: false, hasChanged: f$1 };
Symbol.metadata ??= Symbol("metadata"), a$1.litPropertyMetadata ??= /* @__PURE__ */ new WeakMap();
let y$1 = class y extends HTMLElement {
  static addInitializer(t2) {
    this._$Ei(), (this.l ??= []).push(t2);
  }
  static get observedAttributes() {
    return this.finalize(), this._$Eh && [...this._$Eh.keys()];
  }
  static createProperty(t2, s2 = b$1) {
    if (s2.state && (s2.attribute = false), this._$Ei(), this.prototype.hasOwnProperty(t2) && ((s2 = Object.create(s2)).wrapped = true), this.elementProperties.set(t2, s2), !s2.noAccessor) {
      const i3 = Symbol(), h2 = this.getPropertyDescriptor(t2, i3, s2);
      void 0 !== h2 && e$2(this.prototype, t2, h2);
    }
  }
  static getPropertyDescriptor(t2, s2, i3) {
    const { get: e2, set: r2 } = h$1(this.prototype, t2) ?? { get() {
      return this[s2];
    }, set(t3) {
      this[s2] = t3;
    } };
    return { get: e2, set(s3) {
      const h2 = e2?.call(this);
      r2?.call(this, s3), this.requestUpdate(t2, h2, i3);
    }, configurable: true, enumerable: true };
  }
  static getPropertyOptions(t2) {
    return this.elementProperties.get(t2) ?? b$1;
  }
  static _$Ei() {
    if (this.hasOwnProperty(d$1("elementProperties"))) return;
    const t2 = n$2(this);
    t2.finalize(), void 0 !== t2.l && (this.l = [...t2.l]), this.elementProperties = new Map(t2.elementProperties);
  }
  static finalize() {
    if (this.hasOwnProperty(d$1("finalized"))) return;
    if (this.finalized = true, this._$Ei(), this.hasOwnProperty(d$1("properties"))) {
      const t3 = this.properties, s2 = [...r$4(t3), ...o$3(t3)];
      for (const i3 of s2) this.createProperty(i3, t3[i3]);
    }
    const t2 = this[Symbol.metadata];
    if (null !== t2) {
      const s2 = litPropertyMetadata.get(t2);
      if (void 0 !== s2) for (const [t3, i3] of s2) this.elementProperties.set(t3, i3);
    }
    this._$Eh = /* @__PURE__ */ new Map();
    for (const [t3, s2] of this.elementProperties) {
      const i3 = this._$Eu(t3, s2);
      void 0 !== i3 && this._$Eh.set(i3, t3);
    }
    this.elementStyles = this.finalizeStyles(this.styles);
  }
  static finalizeStyles(s2) {
    const i3 = [];
    if (Array.isArray(s2)) {
      const e2 = new Set(s2.flat(1 / 0).reverse());
      for (const s3 of e2) i3.unshift(c$2(s3));
    } else void 0 !== s2 && i3.push(c$2(s2));
    return i3;
  }
  static _$Eu(t2, s2) {
    const i3 = s2.attribute;
    return false === i3 ? void 0 : "string" == typeof i3 ? i3 : "string" == typeof t2 ? t2.toLowerCase() : void 0;
  }
  constructor() {
    super(), this._$Ep = void 0, this.isUpdatePending = false, this.hasUpdated = false, this._$Em = null, this._$Ev();
  }
  _$Ev() {
    this._$ES = new Promise((t2) => this.enableUpdating = t2), this._$AL = /* @__PURE__ */ new Map(), this._$E_(), this.requestUpdate(), this.constructor.l?.forEach((t2) => t2(this));
  }
  addController(t2) {
    (this._$EO ??= /* @__PURE__ */ new Set()).add(t2), void 0 !== this.renderRoot && this.isConnected && t2.hostConnected?.();
  }
  removeController(t2) {
    this._$EO?.delete(t2);
  }
  _$E_() {
    const t2 = /* @__PURE__ */ new Map(), s2 = this.constructor.elementProperties;
    for (const i3 of s2.keys()) this.hasOwnProperty(i3) && (t2.set(i3, this[i3]), delete this[i3]);
    t2.size > 0 && (this._$Ep = t2);
  }
  createRenderRoot() {
    const t2 = this.shadowRoot ?? this.attachShadow(this.constructor.shadowRootOptions);
    return S$1(t2, this.constructor.elementStyles), t2;
  }
  connectedCallback() {
    this.renderRoot ??= this.createRenderRoot(), this.enableUpdating(true), this._$EO?.forEach((t2) => t2.hostConnected?.());
  }
  enableUpdating(t2) {
  }
  disconnectedCallback() {
    this._$EO?.forEach((t2) => t2.hostDisconnected?.());
  }
  attributeChangedCallback(t2, s2, i3) {
    this._$AK(t2, i3);
  }
  _$ET(t2, s2) {
    const i3 = this.constructor.elementProperties.get(t2), e2 = this.constructor._$Eu(t2, i3);
    if (void 0 !== e2 && true === i3.reflect) {
      const h2 = (void 0 !== i3.converter?.toAttribute ? i3.converter : u$1).toAttribute(s2, i3.type);
      this._$Em = t2, null == h2 ? this.removeAttribute(e2) : this.setAttribute(e2, h2), this._$Em = null;
    }
  }
  _$AK(t2, s2) {
    const i3 = this.constructor, e2 = i3._$Eh.get(t2);
    if (void 0 !== e2 && this._$Em !== e2) {
      const t3 = i3.getPropertyOptions(e2), h2 = "function" == typeof t3.converter ? { fromAttribute: t3.converter } : void 0 !== t3.converter?.fromAttribute ? t3.converter : u$1;
      this._$Em = e2;
      const r2 = h2.fromAttribute(s2, t3.type);
      this[e2] = r2 ?? this._$Ej?.get(e2) ?? r2, this._$Em = null;
    }
  }
  requestUpdate(t2, s2, i3, e2 = false, h2) {
    if (void 0 !== t2) {
      const r2 = this.constructor;
      if (false === e2 && (h2 = this[t2]), i3 ??= r2.getPropertyOptions(t2), !((i3.hasChanged ?? f$1)(h2, s2) || i3.useDefault && i3.reflect && h2 === this._$Ej?.get(t2) && !this.hasAttribute(r2._$Eu(t2, i3)))) return;
      this.C(t2, s2, i3);
    }
    false === this.isUpdatePending && (this._$ES = this._$EP());
  }
  C(t2, s2, { useDefault: i3, reflect: e2, wrapped: h2 }, r2) {
    i3 && !(this._$Ej ??= /* @__PURE__ */ new Map()).has(t2) && (this._$Ej.set(t2, r2 ?? s2 ?? this[t2]), true !== h2 || void 0 !== r2) || (this._$AL.has(t2) || (this.hasUpdated || i3 || (s2 = void 0), this._$AL.set(t2, s2)), true === e2 && this._$Em !== t2 && (this._$Eq ??= /* @__PURE__ */ new Set()).add(t2));
  }
  async _$EP() {
    this.isUpdatePending = true;
    try {
      await this._$ES;
    } catch (t3) {
      Promise.reject(t3);
    }
    const t2 = this.scheduleUpdate();
    return null != t2 && await t2, !this.isUpdatePending;
  }
  scheduleUpdate() {
    return this.performUpdate();
  }
  performUpdate() {
    if (!this.isUpdatePending) return;
    if (!this.hasUpdated) {
      if (this.renderRoot ??= this.createRenderRoot(), this._$Ep) {
        for (const [t4, s3] of this._$Ep) this[t4] = s3;
        this._$Ep = void 0;
      }
      const t3 = this.constructor.elementProperties;
      if (t3.size > 0) for (const [s3, i3] of t3) {
        const { wrapped: t4 } = i3, e2 = this[s3];
        true !== t4 || this._$AL.has(s3) || void 0 === e2 || this.C(s3, void 0, i3, e2);
      }
    }
    let t2 = false;
    const s2 = this._$AL;
    try {
      t2 = this.shouldUpdate(s2), t2 ? (this.willUpdate(s2), this._$EO?.forEach((t3) => t3.hostUpdate?.()), this.update(s2)) : this._$EM();
    } catch (s3) {
      throw t2 = false, this._$EM(), s3;
    }
    t2 && this._$AE(s2);
  }
  willUpdate(t2) {
  }
  _$AE(t2) {
    this._$EO?.forEach((t3) => t3.hostUpdated?.()), this.hasUpdated || (this.hasUpdated = true, this.firstUpdated(t2)), this.updated(t2);
  }
  _$EM() {
    this._$AL = /* @__PURE__ */ new Map(), this.isUpdatePending = false;
  }
  get updateComplete() {
    return this.getUpdateComplete();
  }
  getUpdateComplete() {
    return this._$ES;
  }
  shouldUpdate(t2) {
    return true;
  }
  update(t2) {
    this._$Eq &&= this._$Eq.forEach((t3) => this._$ET(t3, this[t3])), this._$EM();
  }
  updated(t2) {
  }
  firstUpdated(t2) {
  }
};
y$1.elementStyles = [], y$1.shadowRootOptions = { mode: "open" }, y$1[d$1("elementProperties")] = /* @__PURE__ */ new Map(), y$1[d$1("finalized")] = /* @__PURE__ */ new Map(), p$3?.({ ReactiveElement: y$1 }), (a$1.reactiveElementVersions ??= []).push("2.1.2");
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
const t$2 = globalThis, i$2 = (t2) => t2, s$1 = t$2.trustedTypes, e$1 = s$1 ? s$1.createPolicy("lit-html", { createHTML: (t2) => t2 }) : void 0, h = "$lit$", o$2 = `lit$${Math.random().toFixed(9).slice(2)}$`, n$1 = "?" + o$2, r$3 = `<${n$1}>`, l$1 = document, c = () => l$1.createComment(""), a = (t2) => null === t2 || "object" != typeof t2 && "function" != typeof t2, u = Array.isArray, d = (t2) => u(t2) || "function" == typeof t2?.[Symbol.iterator], f = "[ 	\n\f\r]", v = /<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g, _ = /-->/g, m$1 = />/g, p$2 = RegExp(`>|${f}(?:([^\\s"'>=/]+)(${f}*=${f}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`, "g"), g = /'/g, $ = /"/g, y2 = /^(?:script|style|textarea|title)$/i, x = (t2) => (i3, ...s2) => ({ _$litType$: t2, strings: i3, values: s2 }), b = x(1), w = x(2), E = Symbol.for("lit-noChange"), A = Symbol.for("lit-nothing"), C = /* @__PURE__ */ new WeakMap(), P = l$1.createTreeWalker(l$1, 129);
function V(t2, i3) {
  if (!u(t2) || !t2.hasOwnProperty("raw")) throw Error("invalid template strings array");
  return void 0 !== e$1 ? e$1.createHTML(i3) : i3;
}
const N = (t2, i3) => {
  const s2 = t2.length - 1, e2 = [];
  let n3, l2 = 2 === i3 ? "<svg>" : 3 === i3 ? "<math>" : "", c2 = v;
  for (let i4 = 0; i4 < s2; i4++) {
    const s3 = t2[i4];
    let a2, u2, d2 = -1, f2 = 0;
    for (; f2 < s3.length && (c2.lastIndex = f2, u2 = c2.exec(s3), null !== u2); ) f2 = c2.lastIndex, c2 === v ? "!--" === u2[1] ? c2 = _ : void 0 !== u2[1] ? c2 = m$1 : void 0 !== u2[2] ? (y2.test(u2[2]) && (n3 = RegExp("</" + u2[2], "g")), c2 = p$2) : void 0 !== u2[3] && (c2 = p$2) : c2 === p$2 ? ">" === u2[0] ? (c2 = n3 ?? v, d2 = -1) : void 0 === u2[1] ? d2 = -2 : (d2 = c2.lastIndex - u2[2].length, a2 = u2[1], c2 = void 0 === u2[3] ? p$2 : '"' === u2[3] ? $ : g) : c2 === $ || c2 === g ? c2 = p$2 : c2 === _ || c2 === m$1 ? c2 = v : (c2 = p$2, n3 = void 0);
    const x2 = c2 === p$2 && t2[i4 + 1].startsWith("/>") ? " " : "";
    l2 += c2 === v ? s3 + r$3 : d2 >= 0 ? (e2.push(a2), s3.slice(0, d2) + h + s3.slice(d2) + o$2 + x2) : s3 + o$2 + (-2 === d2 ? i4 : x2);
  }
  return [V(t2, l2 + (t2[s2] || "<?>") + (2 === i3 ? "</svg>" : 3 === i3 ? "</math>" : "")), e2];
};
class S {
  constructor({ strings: t2, _$litType$: i3 }, e2) {
    let r2;
    this.parts = [];
    let l2 = 0, a2 = 0;
    const u2 = t2.length - 1, d2 = this.parts, [f2, v2] = N(t2, i3);
    if (this.el = S.createElement(f2, e2), P.currentNode = this.el.content, 2 === i3 || 3 === i3) {
      const t3 = this.el.content.firstChild;
      t3.replaceWith(...t3.childNodes);
    }
    for (; null !== (r2 = P.nextNode()) && d2.length < u2; ) {
      if (1 === r2.nodeType) {
        if (r2.hasAttributes()) for (const t3 of r2.getAttributeNames()) if (t3.endsWith(h)) {
          const i4 = v2[a2++], s2 = r2.getAttribute(t3).split(o$2), e3 = /([.?@])?(.*)/.exec(i4);
          d2.push({ type: 1, index: l2, name: e3[2], strings: s2, ctor: "." === e3[1] ? I : "?" === e3[1] ? L : "@" === e3[1] ? z : H }), r2.removeAttribute(t3);
        } else t3.startsWith(o$2) && (d2.push({ type: 6, index: l2 }), r2.removeAttribute(t3));
        if (y2.test(r2.tagName)) {
          const t3 = r2.textContent.split(o$2), i4 = t3.length - 1;
          if (i4 > 0) {
            r2.textContent = s$1 ? s$1.emptyScript : "";
            for (let s2 = 0; s2 < i4; s2++) r2.append(t3[s2], c()), P.nextNode(), d2.push({ type: 2, index: ++l2 });
            r2.append(t3[i4], c());
          }
        }
      } else if (8 === r2.nodeType) if (r2.data === n$1) d2.push({ type: 2, index: l2 });
      else {
        let t3 = -1;
        for (; -1 !== (t3 = r2.data.indexOf(o$2, t3 + 1)); ) d2.push({ type: 7, index: l2 }), t3 += o$2.length - 1;
      }
      l2++;
    }
  }
  static createElement(t2, i3) {
    const s2 = l$1.createElement("template");
    return s2.innerHTML = t2, s2;
  }
}
function M(t2, i3, s2 = t2, e2) {
  if (i3 === E) return i3;
  let h2 = void 0 !== e2 ? s2._$Co?.[e2] : s2._$Cl;
  const o2 = a(i3) ? void 0 : i3._$litDirective$;
  return h2?.constructor !== o2 && (h2?._$AO?.(false), void 0 === o2 ? h2 = void 0 : (h2 = new o2(t2), h2._$AT(t2, s2, e2)), void 0 !== e2 ? (s2._$Co ??= [])[e2] = h2 : s2._$Cl = h2), void 0 !== h2 && (i3 = M(t2, h2._$AS(t2, i3.values), h2, e2)), i3;
}
class R {
  constructor(t2, i3) {
    this._$AV = [], this._$AN = void 0, this._$AD = t2, this._$AM = i3;
  }
  get parentNode() {
    return this._$AM.parentNode;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  u(t2) {
    const { el: { content: i3 }, parts: s2 } = this._$AD, e2 = (t2?.creationScope ?? l$1).importNode(i3, true);
    P.currentNode = e2;
    let h2 = P.nextNode(), o2 = 0, n3 = 0, r2 = s2[0];
    for (; void 0 !== r2; ) {
      if (o2 === r2.index) {
        let i4;
        2 === r2.type ? i4 = new k(h2, h2.nextSibling, this, t2) : 1 === r2.type ? i4 = new r2.ctor(h2, r2.name, r2.strings, this, t2) : 6 === r2.type && (i4 = new Z(h2, this, t2)), this._$AV.push(i4), r2 = s2[++n3];
      }
      o2 !== r2?.index && (h2 = P.nextNode(), o2++);
    }
    return P.currentNode = l$1, e2;
  }
  p(t2) {
    let i3 = 0;
    for (const s2 of this._$AV) void 0 !== s2 && (void 0 !== s2.strings ? (s2._$AI(t2, s2, i3), i3 += s2.strings.length - 2) : s2._$AI(t2[i3])), i3++;
  }
}
class k {
  get _$AU() {
    return this._$AM?._$AU ?? this._$Cv;
  }
  constructor(t2, i3, s2, e2) {
    this.type = 2, this._$AH = A, this._$AN = void 0, this._$AA = t2, this._$AB = i3, this._$AM = s2, this.options = e2, this._$Cv = e2?.isConnected ?? true;
  }
  get parentNode() {
    let t2 = this._$AA.parentNode;
    const i3 = this._$AM;
    return void 0 !== i3 && 11 === t2?.nodeType && (t2 = i3.parentNode), t2;
  }
  get startNode() {
    return this._$AA;
  }
  get endNode() {
    return this._$AB;
  }
  _$AI(t2, i3 = this) {
    t2 = M(this, t2, i3), a(t2) ? t2 === A || null == t2 || "" === t2 ? (this._$AH !== A && this._$AR(), this._$AH = A) : t2 !== this._$AH && t2 !== E && this._(t2) : void 0 !== t2._$litType$ ? this.$(t2) : void 0 !== t2.nodeType ? this.T(t2) : d(t2) ? this.k(t2) : this._(t2);
  }
  O(t2) {
    return this._$AA.parentNode.insertBefore(t2, this._$AB);
  }
  T(t2) {
    this._$AH !== t2 && (this._$AR(), this._$AH = this.O(t2));
  }
  _(t2) {
    this._$AH !== A && a(this._$AH) ? this._$AA.nextSibling.data = t2 : this.T(l$1.createTextNode(t2)), this._$AH = t2;
  }
  $(t2) {
    const { values: i3, _$litType$: s2 } = t2, e2 = "number" == typeof s2 ? this._$AC(t2) : (void 0 === s2.el && (s2.el = S.createElement(V(s2.h, s2.h[0]), this.options)), s2);
    if (this._$AH?._$AD === e2) this._$AH.p(i3);
    else {
      const t3 = new R(e2, this), s3 = t3.u(this.options);
      t3.p(i3), this.T(s3), this._$AH = t3;
    }
  }
  _$AC(t2) {
    let i3 = C.get(t2.strings);
    return void 0 === i3 && C.set(t2.strings, i3 = new S(t2)), i3;
  }
  k(t2) {
    u(this._$AH) || (this._$AH = [], this._$AR());
    const i3 = this._$AH;
    let s2, e2 = 0;
    for (const h2 of t2) e2 === i3.length ? i3.push(s2 = new k(this.O(c()), this.O(c()), this, this.options)) : s2 = i3[e2], s2._$AI(h2), e2++;
    e2 < i3.length && (this._$AR(s2 && s2._$AB.nextSibling, e2), i3.length = e2);
  }
  _$AR(t2 = this._$AA.nextSibling, s2) {
    for (this._$AP?.(false, true, s2); t2 !== this._$AB; ) {
      const s3 = i$2(t2).nextSibling;
      i$2(t2).remove(), t2 = s3;
    }
  }
  setConnected(t2) {
    void 0 === this._$AM && (this._$Cv = t2, this._$AP?.(t2));
  }
}
class H {
  get tagName() {
    return this.element.tagName;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  constructor(t2, i3, s2, e2, h2) {
    this.type = 1, this._$AH = A, this._$AN = void 0, this.element = t2, this.name = i3, this._$AM = e2, this.options = h2, s2.length > 2 || "" !== s2[0] || "" !== s2[1] ? (this._$AH = Array(s2.length - 1).fill(new String()), this.strings = s2) : this._$AH = A;
  }
  _$AI(t2, i3 = this, s2, e2) {
    const h2 = this.strings;
    let o2 = false;
    if (void 0 === h2) t2 = M(this, t2, i3, 0), o2 = !a(t2) || t2 !== this._$AH && t2 !== E, o2 && (this._$AH = t2);
    else {
      const e3 = t2;
      let n3, r2;
      for (t2 = h2[0], n3 = 0; n3 < h2.length - 1; n3++) r2 = M(this, e3[s2 + n3], i3, n3), r2 === E && (r2 = this._$AH[n3]), o2 ||= !a(r2) || r2 !== this._$AH[n3], r2 === A ? t2 = A : t2 !== A && (t2 += (r2 ?? "") + h2[n3 + 1]), this._$AH[n3] = r2;
    }
    o2 && !e2 && this.j(t2);
  }
  j(t2) {
    t2 === A ? this.element.removeAttribute(this.name) : this.element.setAttribute(this.name, t2 ?? "");
  }
}
class I extends H {
  constructor() {
    super(...arguments), this.type = 3;
  }
  j(t2) {
    this.element[this.name] = t2 === A ? void 0 : t2;
  }
}
class L extends H {
  constructor() {
    super(...arguments), this.type = 4;
  }
  j(t2) {
    this.element.toggleAttribute(this.name, !!t2 && t2 !== A);
  }
}
class z extends H {
  constructor(t2, i3, s2, e2, h2) {
    super(t2, i3, s2, e2, h2), this.type = 5;
  }
  _$AI(t2, i3 = this) {
    if ((t2 = M(this, t2, i3, 0) ?? A) === E) return;
    const s2 = this._$AH, e2 = t2 === A && s2 !== A || t2.capture !== s2.capture || t2.once !== s2.once || t2.passive !== s2.passive, h2 = t2 !== A && (s2 === A || e2);
    e2 && this.element.removeEventListener(this.name, this, s2), h2 && this.element.addEventListener(this.name, this, t2), this._$AH = t2;
  }
  handleEvent(t2) {
    "function" == typeof this._$AH ? this._$AH.call(this.options?.host ?? this.element, t2) : this._$AH.handleEvent(t2);
  }
}
class Z {
  constructor(t2, i3, s2) {
    this.element = t2, this.type = 6, this._$AN = void 0, this._$AM = i3, this.options = s2;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  _$AI(t2) {
    M(this, t2);
  }
}
const B = t$2.litHtmlPolyfillSupport;
B?.(S, k), (t$2.litHtmlVersions ??= []).push("3.3.3");
const D = (t2, i3, s2) => {
  const e2 = s2?.renderBefore ?? i3;
  let h2 = e2._$litPart$;
  if (void 0 === h2) {
    const t3 = s2?.renderBefore ?? null;
    e2._$litPart$ = h2 = new k(i3.insertBefore(c(), t3), t3, void 0, s2 ?? {});
  }
  return h2._$AI(t2), h2;
};
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
const s = globalThis;
let i$1 = class i extends y$1 {
  constructor() {
    super(...arguments), this.renderOptions = { host: this }, this._$Do = void 0;
  }
  createRenderRoot() {
    const t2 = super.createRenderRoot();
    return this.renderOptions.renderBefore ??= t2.firstChild, t2;
  }
  update(t2) {
    const r2 = this.render();
    this.hasUpdated || (this.renderOptions.isConnected = this.isConnected), super.update(t2), this._$Do = D(r2, this.renderRoot, this.renderOptions);
  }
  connectedCallback() {
    super.connectedCallback(), this._$Do?.setConnected(true);
  }
  disconnectedCallback() {
    super.disconnectedCallback(), this._$Do?.setConnected(false);
  }
  render() {
    return E;
  }
};
i$1._$litElement$ = true, i$1["finalized"] = true, s.litElementHydrateSupport?.({ LitElement: i$1 });
const o$1 = s.litElementPolyfillSupport;
o$1?.({ LitElement: i$1 });
(s.litElementVersions ??= []).push("4.2.2");
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
const o = { attribute: true, type: String, converter: u$1, reflect: false, hasChanged: f$1 }, r$2 = (t2 = o, e2, r2) => {
  const { kind: n3, metadata: i3 } = r2;
  let s2 = globalThis.litPropertyMetadata.get(i3);
  if (void 0 === s2 && globalThis.litPropertyMetadata.set(i3, s2 = /* @__PURE__ */ new Map()), "setter" === n3 && ((t2 = Object.create(t2)).wrapped = true), s2.set(r2.name, t2), "accessor" === n3) {
    const { name: o2 } = r2;
    return { set(r3) {
      const n4 = e2.get.call(this);
      e2.set.call(this, r3), this.requestUpdate(o2, n4, t2, true, r3);
    }, init(e3) {
      return void 0 !== e3 && this.C(o2, void 0, t2, e3), e3;
    } };
  }
  if ("setter" === n3) {
    const { name: o2 } = r2;
    return function(r3) {
      const n4 = this[o2];
      e2.call(this, r3), this.requestUpdate(o2, n4, t2, true, r3);
    };
  }
  throw Error("Unsupported decorator location: " + n3);
};
function n2(t2) {
  return (e2, o2) => "object" == typeof o2 ? r$2(t2, e2, o2) : ((t3, e3, o3) => {
    const r2 = e3.hasOwnProperty(o3);
    return e3.constructor.createProperty(o3, t3), r2 ? Object.getOwnPropertyDescriptor(e3, o3) : void 0;
  })(t2, e2, o2);
}
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
function r$1(r2) {
  return n2({ ...r2, state: true, attribute: false });
}
function defineOnce(tagName, cls) {
  if (customElements.get(tagName) !== void 0) {
    return false;
  }
  customElements.define(tagName, cls);
  return true;
}
const customElement = (tagName) => (cls) => {
  defineOnce(tagName, cls);
};
const STRINGS = {
  en: {
    card_name: "Danfoss Ally — Schedule",
    card_description: "Weekly schedule of a Danfoss Ally room (cloud). Minimal card — editing comes later.",
    no_room: "No room selected",
    unknown_room: "Unknown room ({id})",
    loading: "Loading…",
    version: "Version {version}",
    reload_available: "A new version of the card is available.",
    reload: "Reload",
    pick_room: "Room",
    rooms_unavailable: "Room list unavailable (the integration may not expose it yet).",
    read_only: "Read-only (not an administrator).",
    comfort: "Comfort",
    setback: "Setback",
    refresh: "Refresh",
    last_read: "Last read {when}",
    never_read: "Not read yet",
    schedule_unavailable: "Schedule unavailable (not yet exposed by the integration).",
    setback_all_day: "Setback all day",
    heads_heading: "Thermostats",
    heads_none: "No thermostat in this room.",
    head_online: "Online",
    head_offline: "Offline",
    head_schedule_on: "Schedule active",
    head_schedule_off: "Not following the schedule",
    head_inconsistent: "Inconsistent (left in manual mode)",
    head_mounting: "Mounting mode (not regulating)",
    day_mon: "Mon",
    day_tue: "Tue",
    day_wed: "Wed",
    day_thu: "Thu",
    day_fri: "Fri",
    day_sat: "Sat",
    day_sun: "Sun",
    range_label: "Comfort {start}–{end}",
    degree: "{value} °C",
    setpoint_requested: "Requested: {value}. Not read back yet.",
    // --- Lot 5 : édition ---
    edit: "Edit",
    cancel: "Cancel",
    save: "Save",
    saving: "Saving…",
    discard: "Discard changes",
    add_range: "Add a range",
    delete_range: "Delete this range",
    range_start: "Start",
    range_end: "End",
    transitions_count: "{n} / {max}",
    transitions_aria: "{day}: {n} of {max} transitions",
    transitions_aria_one: "{day}: {n} of {max} transitions",
    transitions_label: "transitions",
    midnight_note: "The thermostat drops the midnight step and keeps the previous evening setpoint until the first range.",
    copy_day: "Copy to…",
    copy_apply: "Copy",
    copy_cancel: "Close",
    copy_heading: "Copy {day} to:",
    copy_select_all: "All days",
    no_changes: "No unsaved changes.",
    save_blocked: "Fix the invalid days before saving.",
    unsaved_hint: "Unsaved changes — save or discard.",
    leave_confirm: "Discard your unsaved schedule changes?",
    leave_saving: "The schedule is being sent. Leaving does not stop it, and you may not see whether it worked. Leave anyway?",
    beforeunload: "You have unsaved schedule changes.",
    // Erreurs (contrat §5.4)
    err_invalid_time: "Invalid time",
    err_empty_or_reversed: "Empty or reversed range",
    err_overlap: "Overlapping ranges",
    err_too_many_transitions: "Too many transitions (max {max})",
    err_unknown_target: "Unknown room",
    err_grouped_device: "Grouped thermostat: target its room",
    err_not_admin: "You are not an administrator",
    err_cloud_refused: "The cloud refused the change",
    err_session_expired: "Session expired, retry shortly",
    err_unknown: "The change could not be sent",
    // Suivi du lot
    job_heading: "Last send",
    job_status_sent: "Sent to the cloud",
    job_status_applied: "Applied to all thermostats",
    job_status_partial: "Applied to some thermostats",
    job_status_unverified: "Sent (not verified)",
    job_status_failed: "Refused by the cloud",
    head_job_pending: "Pending",
    head_job_applied: "Applied",
    head_job_mismatch: "Different",
    head_job_unreachable: "Unreachable",
    head_job_unverified: "Not verified",
    // Retour au programme (R4)
    restore_schedule: "Back to schedule",
    restore_hint: "A thermostat no longer follows its schedule.",
    restore_done: "Restore sent.",
    // --- Axe D : carte pièce + panneau ---
    room_card_name: "Danfoss Ally — Room",
    room_card_description: "A Danfoss Ally room at a glance: climate, schedule, thermostats and actions.",
    current_temp: "Current {value}",
    setpoint_label: "Setpoint {value}",
    mode_label: "Mode {mode}",
    mode_at_home: "Comfort",
    mode_leaving_home: "Setback",
    mode_manual: "Manual",
    mode_pause: "Pause",
    mode_holiday: "Holiday",
    mode_schedule: "Schedule",
    reading_temperature: "Temperature",
    reading_valve_opening: "Valve opening",
    reading_window: "Window",
    reading_window_open: "Open",
    reading_window_closed: "Closed",
    reading_battery: "Battery",
    reading_heat_required: "Heat required",
    warmer: "Warmer",
    cooler: "Cooler",
    edit_schedule: "Edit schedule",
    setpoint_readonly: "Setpoint set from the schedule or the thermostat.",
    head_battery: "Battery {value}%",
    head_valve: "Valve {value}%",
    head_window_open: "Window open",
    head_window_blind: "No open-window detection",
    head_window_blind_why: "Detection switched off, or covered-radiator mode (room sensor): the head does not detect an open window.",
    head_low_battery: "Low battery",
    head_child_lock: "Child lock",
    head_fault: "Fault {code}",
    // Onglets du panneau et historique d'une pièce
    tabs_label: "Panel tabs",
    tab_building: "Building",
    room_previous: "Previous room: {name}",
    room_next: "Next room: {name}",
    room_schedule_title: "Setpoints and schedule",
    schedule_read: "Schedule read {when}",
    hist_title: "History",
    hist_more: "Valves, heat demand and relay",
    hist_period: "Period",
    hist_day: "Day",
    hist_days_n: "{n} days",
    hist_previous: "Previous period",
    hist_next: "Next period",
    hist_no_rooms: "No room to show.",
    hist_loading: "Reading the history…",
    hist_reading: "Reading of the period",
    hist_read_sensor: "The room sensor read {mean} on average, from {min} to {max}.",
    hist_read_heads: "The thermostats read {mean} on average, from {min} to {max}.",
    hist_read_below: "The temperature was more than {margin} below the setpoint {share} of the time.",
    hist_read_valve: "The valves were open at {mean} on average.",
    hist_read_full: "At least one valve was at {full} or more {share} of the time.",
    hist_read_relay: "The boiler relay was on {share} of the time.",
    hist_read_nothing: "Not enough measurements over this period to say anything.",
    hist_read_caveat: "Shares are of the measured time. These are findings, not their cause.",
    hist_read_hourly: "Beyond 3 days, the shares for the temperature and the valves come from hourly averages.",
    hist_missing: "Not measured: {list}.",
    hist_gaps: "Incomplete measurements (least complete one of each kind): {list}.",
    hist_gap_item: "{name} ({share} of the period)",
    hist_temperature: "Temperature ({unit})",
    hist_valve: "Valve opening (%)",
    hist_demand: "Heat demand",
    hist_relay: "Boiler relay",
    hist_setpoint: "Room setpoint",
    hist_sensor: "Room sensor",
    hist_no_sensor: "No room sensor known for this room.",
    hist_no_relay: "No linked relay known for this room.",
    hist_on: "On",
    hist_off: "Off",
    hist_unknown: "No measurement",
    hist_status_no_entity: "{name}: no such measurement in Home Assistant.",
    hist_status_empty: "{name}: nothing recorded over this period.",
    hist_status_error: "{name}: the history could not be read.",
    hist_hourly: "Hourly averages from the long-term statistics; short peaks are smoothed.",
    hist_recent_only: "The setpoint, the heat demand and the relay have no long-term statistics: they only go back as far as Home Assistant's own history.",
    hist_head_note: "A thermostat measures close to the radiator: it reads warmer than the room while heating.",
    hist_table: "Figures of the period",
    hist_col_series: "Measurement",
    hist_col_mean: "Average",
    hist_col_min: "Lowest",
    hist_col_max: "Highest",
    hist_col_on: "On",
    hist_col_coverage: "Measured",
    hist_chart_aria: "{title}. Left and right arrows move the cursor.",
    // Onglets « Équilibrage » et « Loi d'eau »
    tab_balancing: "Balancing",
    tab_curve: "Heating curve",
    heat_bal_title: "Balancing by comparison",
    heat_bal_lead: "Balancing is a matter of comparing: which radiator of a room gives off more than another, which place has heat to spare for another. Two periods are compared, so that a passing gap does not count. This page shows and explains; you decide, and it sets nothing.",
    heat_cmp_title: "Worth a look",
    heat_cmp_inside: "{room}: its radiators",
    heat_cmp_more: "Show {n} more",
    heat_cmp_none: "None of the radiators compared lacks heat over both periods: nothing to adjust.",
    heat_cmp_none_sometimes: "No comparison to suggest, but some radiators are short of heat at times, late, or do not seem to heat or to follow their setpoint: see “Radiator by radiator” below.",
    heat_cmp_missing: "{n} radiators could not be compared: not enough measurements.",
    heat_cmp_missing_one: "{n} radiator could not be compared: not enough measurements.",
    heat_neck_title: "Short of heat while the others have some to spare:",
    heat_neck_clear: "{name}: most of the time ({share}), on {n} days out of {days}.",
    heat_neck_sometimes: "{name}: at times ({share} of the time), on {n} days out of {days}.",
    heat_neck_text: "Look there before touching the heating curve: hotter water for everyone would only make up for these places. Check the radiator, its lockshield valve, and whether a door or window stays open.",
    heat_neck_text_cold: "The whole circuit is short of heat too, but these places are so even when the others have some to spare. Check the radiator, its lockshield valve, and whether a door or window stays open.",
    heat_curve_necks: "Places short of heat while most of the others have some to spare: {n}. Look at them before changing the curve.",
    heat_cmp_alone: "Short of heat, and no neighbouring place was found with some to spare: {names}. Check the radiator on site first; you can also compare them yourself with another place.",
    heat_cmp_pick: "Compare",
    heat_cmp_pick_room: "choose a room",
    heat_cmp_with: "with",
    heat_cmp_own: "its own radiators, side by side",
    heat_cmp_period: "{from} to {to}",
    heat_cmp_metric_valve: "Average valve opening, during the occupied hours. For the same warmth, the less open one is better served.",
    heat_cmp_metric_head: "Temperature read by each head, next to its radiator. A room sensor serves this room, so their setpoint gap does not tell them apart: the hotter head probably stands on the radiator that gives off more.",
    heat_cmp_not_read: "not enough measurements",
    heat_cmp_gap: "{gap} from the setpoint ({setpoint})",
    heat_cmp_uneven: "{b} is short of heat, while {a} has some to spare. The same over both periods.",
    heat_cmp_uneven_sensor: "{b} seems to give off the least and {a} the most, and heat is lacking there. The same over both periods.",
    heat_cmp_no_spare: "{b} is short of heat. {a} is better served, but has nothing to spare.",
    heat_cmp_no_spare_sensor: "Heat is lacking here. {b} seems to give off less than {a}, but {a} has nothing to spare: do not throttle it.",
    heat_cmp_short_alike: "Heat is lacking here, and no difference between them shows over both periods. Nothing says that balancing them against each other would help.",
    heat_cmp_harmless: "Nothing to balance between them. {a} is better served, but {b} holds its setpoint or its valve can still open further.",
    heat_cmp_harmless_sensor: "Nothing to balance between them. {a} seems to give off more than {b}, but heat is not clearly lacking there.",
    heat_cmp_even: "Nothing to adjust between them: no clear difference.",
    heat_cmp_all_open: "All the valves are wide open: comparing them says nothing. Compare with another place.",
    heat_cmp_not_confirmed: "Not settled: what one period shows, the other does not confirm. Wait before touching anything.",
    heat_cmp_setpoints: "The setpoints are more than 0.5 °C apart: they do not compare.",
    heat_cmp_unknown: "Nothing to compare yet. It takes two heated radiators or places, each with its setpoint and two occupied days in each of the two periods.",
    heat_cmp_todo: "What to do, in this order",
    heat_cmp_doubt_cold: "{b} is 2 °C or more under its setpoint: look first for an open window, an air extraction or a radiator that stays cold.",
    heat_cmp_doubt_sources: "{a} is measured next to its radiators, at least in part, and {b} by a room sensor: {a} may be cooler than shown. Check with a thermometer before you conclude.",
    heat_cmp_doubt_head: "A head read 30 °C or more: check that it is neither covered nor badly placed. It may distort this comparison.",
    heat_cmp_step_check: "On {b}: open window, covered head, air in the radiator, lockshield valve not fully open.",
    heat_cmp_step_check_all: "On site: open window, covered head, air in the radiator, lockshield valve not fully open.",
    heat_cmp_step_touch: "Feel both while they heat: {b} should be clearly cooler than {a}. If not, the flow is not the cause.",
    heat_cmp_step_pipes: "Check that both are fed by the same pipes: this page does not know it. If not, throttling one hardly helps the other.",
    heat_cmp_step_throttle: "Only then, close the lockshield valve of {a} a little (one radiator only), noting its starting position.",
    heat_cmp_step_throttle_room: "Only then, close a little the lockshield valve of one radiator of {a}, noting its starting position. Compare its radiators with one another first, to pick one that is well served.",
    heat_cmp_step_wait: "Note it in the journal, wait for a week of normal use, then open “Compare before / after” there: this same comparison is made again.",
    heat_cmp_step_elsewhere: "If nothing turns up, compare with another place, one that has some to spare.",
    heat_cmp_note: "Note a change on {a}",
    heat_vol_rest: "{name} (the rest)",
    heat_vol_title: "Radiators that do not share the same air?",
    heat_vol_help: "A Danfoss room may cover several places (toilets, floors of a staircase), and several rooms may share the same air. Say here which radiators go together: the comparisons then follow it. Nothing changes in the Danfoss rooms, their schedules or the thermostats.",
    heat_vol_admin: "Only a Home Assistant administrator can change it.",
    heat_vol_new: "Group radiators",
    heat_vol_change: "Change “{name}”",
    heat_vol_delete: "Undo “{name}”",
    heat_vol_reset: "Back to the Danfoss rooms for this circuit",
    heat_vol_confirm_delete: "Undo “{name}”? Its radiators go back to their Danfoss room in the comparisons.",
    heat_vol_confirm_reset: "Undo all the groups of this circuit ({names})? The comparisons follow the Danfoss rooms again.",
    heat_vol_name: "Name of the place",
    heat_vol_example: "for example: boys' toilets",
    heat_vol_heads: "Radiators that share the same air",
    heat_vol_others: "Other rooms of the circuit",
    heat_vol_in: "now in “{name}”",
    heat_vol_gone: "Not in this circuit any more",
    heat_vol_none: "Tick at least one radiator.",
    heat_vol_absent: "“{name}” also has radiators that this circuit does not have any more, so not compared: {names}.",
    heat_vol_moved: "Changed Danfoss room since “{name}” was defined, and still compared there: {names}.",
    heat_vol_lost: "None of the radiators of “{name}” is known any more: {names}.",
    heat_vol_unavailable: "The places you defined could not be read: the comparisons follow the Danfoss rooms.",
    heat_vol_err_file: "The file of the places you defined cannot be read, or comes from a newer version of the integration. It is left as it is; the Home Assistant log says why.",
    heat_vol_err_gone: "This group does not exist any more. Refresh the page.",
    heat_vol_err_name: "Give it a name.",
    heat_vol_err_taken: "A room or another place of this circuit already has this name.",
    heat_help_title: "Finding the cause, and what to do before turning a lockshield valve",
    heat_curve_title: "Heating curve of a circuit",
    heat_curve_lead: "Is the water too hot, or not hot enough? The answer comes from what the valves do. This page gives a direction, never a value for the slope.",
    heat_circuit: "Circuit",
    heat_circuit_n: "{name} ({n} rooms)",
    heat_circuit_n_one: "{name} ({n} room)",
    heat_by_hand: "Choose the rooms by hand",
    heat_no_relay: "No boiler relay is known here. Choose rooms that receive the same water.",
    heat_no_rooms: "No radiator is known for this relay.",
    heat_unresolved: "Rooms linked to the relay whose radiators were not found, so not counted: {names}.",
    heat_rooms_n: "Chosen rooms: {n}",
    heat_rooms_help: "Only choose rooms of the same heating circuit, or the comparison means nothing. Three radiators at least.",
    heat_analyse: "Analyse these rooms",
    heat_loading: "Reading the history of the radiators… It can take a while.",
    heat_error: "The analysis could not be done.",
    heat_retry: "Try again",
    heat_err_old: "The integration running in Home Assistant is older than this page. Restart Home Assistant after the update, then reload the page.",
    heat_err_rights: "Your Home Assistant account is not allowed to read this. Ask an administrator.",
    heat_err_recorder: "Home Assistant's history (the recorder integration) is not running: there is nothing to analyse.",
    heat_err_period: "The chosen days or hours are not accepted: past days only, at most 35 days ago, and an end after the start.",
    heat_err_target: "The circuit or one of the rooms was not found. Refresh the page and choose again.",
    heat_err_other: "Home Assistant did not answer as expected. Its log may say why.",
    heat_window: "{n} days selected, from {from} to {to}, {start}:00–{end}:00. Change days or hours",
    heat_window_one: "1 day selected, {from}, {start}:00–{end}:00. Change days or hours",
    heat_settings: "Days and hours",
    heat_source_setpoints: "Occupied days and hours are found in the room setpoints. Untick holidays and days when the boiler was off.",
    heat_source_given: "Days or hours were chosen by hand.",
    heat_kept: "Home Assistant keeps the detail for {n} days only: older days could not be read. Hourly averages go back further.",
    heat_kept_hour: "Beyond {n} days, the setpoints are known only since the “Active setpoint” sensors were installed: earlier days are not judged.",
    heat_days: "Days to use",
    heat_weekdays: "Tick Monday to Friday",
    heat_hours: "Occupied hours",
    heat_from: "From",
    heat_to: "to",
    heat_hour: "{h}:00",
    heat_hour_auto: "found automatically",
    heat_ready: "Rooms ready at",
    heat_ready_help: "Time the rooms must be warm in the morning. With it, the mornings are checked before a lower slope is suggested.",
    heat_ready_kept: "Home Assistant keeps it, for every circuit and every device.",
    heat_ready_apply: "Press Apply to have Home Assistant keep this choice, for every circuit and every device.",
    heat_ready_visit: "A change here counts for this visit only.",
    heat_curve_hot_day: "The water has some margin by day, but not in the morning.",
    heat_curve_hot_day_text: "By day, few valves are fully open. But when the rooms must be ready, too many valves are still fully open or too many rooms are cold. Do not lower the slope for now. Look first at when the warm-up starts, and at the water during the night.",
    heat_morning: "In the morning, from {time}: {full} of the readings fully open, {cold} cold. Mornings without margin: {tight} out of {n}.",
    heat_morning_none: "In the morning, from {time}: not enough radiators read at their comfort setpoint.",
    heat_morning_unset: "The morning is not checked. Before lowering the slope, give the time the rooms must be ready, in the days and hours settings above.",
    heat_check_late: "the heat comes, but late. See first whether the heating starts early enough before the rooms are used; then compare with a room that is ready on time.",
    heat_check_dead_title: "Does not seem to heat:",
    heat_check_dead: "valve fully open for two hours, the room did not warm up while others did, on {n} days out of the {days} when it could be told. Check for air in the radiator, a stuck valve pin or a closed lockshield valve. A door or window often open looks the same.",
    heat_check_reg_title: "Worth a look, the head does not seem to follow its setpoint:",
    heat_check_reg_open: "valve half open or more although it was at least 1 °C too warm, on {n} days out of the {days} judged. Check first whether the head is covered or badly placed, then heat from elsewhere, a valve stuck open, and the setpoint.",
    heat_check_reg_closed: "valve almost closed although it was at least 1 °C too cold, on {n} days out of the {days} judged. Check first for a window or door open, or wrongly detected by the head, then a stuck valve pin or a badly mounted head.",
    heat_check_reg_both: "The opposite was seen too, at other times.",
    heat_check_reg_sensor: "Judged with the room sensor: medium confidence.",
    heat_check_reg_head: "Judged from what the head itself reads, beside the radiator: low confidence.",
    heat_reg_unknown: "For {n} radiators, nothing tells whether the head follows its setpoint: too few measurements, a covered head, a room sensor without history, or hourly averages.",
    heat_check_calibration_title: "Valve calibration:",
    heat_check_calibration: "the head says it does not know the travel of its valve, so its opening is not reliable. Check that the head is firmly fitted and let it finish its adaptation with the heating on, before touching the lockshield valve.",
    heat_why_calibration: "The head says today that it does not know the travel of its valve: the opening read may be wrong.",
    heat_why_morning: "The morning was not checked: time not given, or fewer than three mornings read.",
    heat_step: "Detail",
    heat_step_15min: "Every 15 minutes (recommended)",
    heat_step_hour: "Hourly averages: less precise",
    heat_apply: "Apply",
    heat_auto: "Back to automatic",
    heat_problem_days: "Tick at least one day.",
    heat_problem_hours_needed: "Give the occupied hours: they could not be found.",
    heat_problem_hours_pair: "Give both the start and the end, or neither.",
    heat_problem_hours_order: "The end must come after the start.",
    heat_no_occupancy: "I do not know when these rooms are occupied.",
    heat_no_occupancy_help: "The recorded setpoints do not show it: none recorded, or the same setpoint day and night. Tick the days and give the hours below: nothing can be read without them.",
    heat_suspect: "suspect day",
    heat_suspect_title: "Suspect day: {days}",
    heat_suspect_text: "Almost every valve was fully open and almost every room cold: the boiler was probably off. Such a day distorts the figures.",
    heat_suspect_exclude: "Leave out and analyse again",
    heat_left_out_title: "Day left out: {days}",
    heat_left_out_text: "Almost every valve was fully open and almost every room cold: the boiler was probably off. It is not counted in the figures.",
    heat_left_out_count: "Count it anyway",
    heat_bal_everywhere: "The whole circuit is short of heat: see first",
    heat_read_short_net: "Clearly short of heat",
    heat_read_short_sometimes: "Short of heat at times",
    heat_read_catching_up: "Late: cold, but warming up",
    heat_read_always_open: "Always fully open, no lack of heat seen",
    heat_read_closed: "Almost always closed, setpoint not read",
    heat_read_well_served: "Amply served",
    heat_read_normal: "Normal",
    heat_read_not_heated: "Room kept from freezing, not heated",
    heat_read_unknown: "Not known: not enough data",
    heat_table_title: "Radiator by radiator",
    heat_table_order: "By room: first those short of heat, the most degrees missing at the top. Those without a reliable measurement come after.",
    heat_missing: "{value} missing",
    heat_missing_unknown: "Short of heat, but the missing degrees are not reliable",
    heat_col_radiator: "Radiator",
    heat_col_reading: "Reading",
    heat_col_setpoint: "Setpoint",
    heat_col_measured: "Measured",
    heat_col_valve: "Valve",
    heat_col_full: "Fully open",
    heat_col_rise: "Warm-up",
    heat_open_room: "Open {room}",
    heat_rise_none: "not enough mornings",
    heat_rise_mornings: "{n} mornings",
    heat_rise_mornings_one: "{n} morning",
    heat_rise_unchecked: "(boiler demand not checked)",
    heat_rise_median: "Warm-up: speed in the morning, valve wide open. Median of the circuit: {value}. A much slower radiator is worth a visit.",
    heat_to_check: "To check on site:",
    heat_check_short: "open window, covered head, air in the radiator; then the flow or the size of the radiator (see “Finding the cause” above the table).",
    heat_check_always_open: "setpoint and mode of the head, covered or badly placed head, valve that does not close. Do not touch the lockshield valve before.",
    heat_check_closed: "setpoint and mode of the head: is this room meant to be heated?",
    heat_check_throttle: "other radiators are short of heat, and this one is amply served. Compare them above before touching its lockshield valve.",
    heat_cause_title: "Finding the cause of a lack of heat",
    heat_cause_text: "Feel the radiator while it heats, valve open:",
    heat_cause_1: "lukewarm inlet: too little flow. Lockshield valve or valve body too closed, or end of the line;",
    heat_cause_2: "hot inlet and hot outlet, but cold room: radiator too small, or a room that loses a lot of heat;",
    heat_cause_3: "hot at the bottom, cold at the top: air to bleed.",
    heat_method_title: "Before turning a lockshield valve",
    heat_method_1: "Rule out the simple causes: window, covered head, air in the radiator.",
    heat_method_2: "Count and note the turns to fully closed, to be able to come back.",
    heat_method_3: "Change one radiator at a time. Rather close a little those amply served than open those short of heat.",
    heat_method_4: "Wait for a week of normal use, then compare in similar weather.",
    heat_curve_hot: "The water seems hotter than needed.",
    heat_curve_hot_text: "Few valves are fully open and the rooms are warm enough. Direction to try: a lower slope.",
    heat_curve_cold: "The water does not seem hot enough.",
    heat_curve_cold_text: "Many valves are fully open and at least half of the radiators are in cold rooms. First check that the boiler was running and in comfort mode. Then, direction to try: a higher slope.",
    heat_curve_imbalance: "The circuit is unbalanced: do not touch the slope yet.",
    heat_curve_imbalance_text: "Some radiators are short of heat, or warm up late, while others are almost closed. Another slope would not settle that.",
    heat_curve_none: "No clear sign.",
    heat_curve_none_text: "The valves point neither to water too hot nor to water too cold. Nothing here calls for changing the slope.",
    heat_curve_unknown: "Nothing can be said yet.",
    heat_curve_unknown_text: "Data are missing. What is needed: three radiators read with their setpoint, over three occupied days at least.",
    heat_curve_figures: "Radiators counted: {n}. Median valve opening: {median}. Almost closed: {closed} of the readings; fully open: {full}; cold readings: {cold}.",
    heat_curve_short: "Radiators short of heat: {n}. Balance first:",
    heat_curve_late: "Radiators that warm up late: {n}. See “Balancing”, and whether the heating starts early enough.",
    heat_curve_to_balancing: "open Balancing",
    heat_rule_title: "Before touching the slope",
    heat_rule_order: "Balance first: one radiator short of flow pushes for hotter water for everyone.",
    heat_rule_direction: "This page gives a direction only. It does not know both the water and the outdoor temperature, and never says by how much.",
    heat_rule_step: "One small step at a time, one circuit at a time, then a week of waiting. Watch the morning warm-up.",
    heat_days_title: "What the valves do, day by day",
    heat_nearly_closed: "almost closed (10 % or less)",
    heat_regulating: "regulating",
    heat_full_open: "fully open (90 % or more)",
    heat_col_split: "Share of the readings",
    heat_col_median: "Median valve",
    heat_col_cold: "Cold readings",
    heat_cold_note: "A cold reading: more than 1 °C below the setpoint. Median valve: half of the readings are more open, half less.",
    heat_col_outdoor: "Outdoors",
    heat_col_water: "Water",
    heat_degrees_note: "Outdoors and water: averages over the occupied hours; the water only while the boiler relay is on, when its history is known.",
    heat_rule_direction_known: "This page gives a direction only, never by how much, even with the water and outdoor temperatures.",
    heat_why_no_outdoor: "The outdoor temperature is not known.",
    heat_why_no_water_only: "The water temperature is not known.",
    heat_slope_even: "Cold days and mild days: the valves work alike",
    heat_slope_even_text: "The slope seems to follow the weather. If the water is too hot or not hot enough, it is so in all weathers.",
    heat_slope_flat: "The valves open more on cold days",
    heat_slope_flat_text: "The water may not rise enough when it is cold: a steeper slope would be the direction to look in, once the circuit is balanced.",
    heat_slope_steep: "The valves open less on cold days",
    heat_slope_steep_text: "The water may rise too much when it is cold: a gentler slope would be the direction to look in, once the circuit is balanced.",
    heat_slope_unknown: "Cold days and mild days: no comparison",
    heat_slope_why_circuit: "The circuit itself could not be read.",
    heat_slope_why_outdoor: "The outdoor sensor has no measurement on these days.",
    heat_slope_why_alike: "The days read are too much alike outdoors: at least 5 °C between the cold and the mild ones, and two days of each, are needed.",
    heat_slope_why_limit: "The valves are fully open, or almost closed, most of the time on both: they cannot tell the days apart.",
    heat_slope_why_suspect: "The boiler was probably off on these days.",
    heat_slope_why_against: "The valves of the cold and mild days point one way, the circuit's reading above the other: leave the slope alone and look again with more days.",
    heat_slope_why_other: "These days cannot be compared.",
    heat_slope_colder: "Cold days ({n}), {outdoor} outdoors.",
    heat_slope_milder: "Mild days ({n}), {outdoor} outdoors.",
    heat_slope_water: "Water at {water}.",
    heat_slope_valves: "Median valve {median}, fully open {full}, cold readings {cold}.",
    heat_slope_few: "Fewer than three days on one side: to be confirmed. Sun, wind and people count too.",
    heat_probe_title: "Water and outdoor sensors",
    heat_probe_help: "Two temperature sensors of Home Assistant, only read. The outdoor one serves every circuit; the water one is that of this circuit's flow. Nothing is set in the heating.",
    heat_probe_outdoor: "Outdoor temperature",
    heat_probe_water: "Water temperature of this circuit",
    heat_probe_none: "none",
    heat_probe_gone: "sensor deleted since",
    heat_probe_by_hand: "The water sensor goes with a boiler relay: rooms picked by hand have none.",
    heat_probe_admin: "Only an administrator can choose them.",
    heat_probe_err_file: "The file of the water and outdoor sensors cannot be read, or comes from a newer version of the integration. It is left as it is; the Home Assistant log says why.",
    heat_probe_err_gone: "This sensor does not exist any more. Choose another one.",
    heat_probe_err_kind: "Home Assistant keeps no temperature history for this sensor. Choose another one.",
    heat_excluded_n: "Radiators not counted: {n} of {total}",
    heat_level_none: "Confidence: none. What is missing",
    heat_level_low: "Confidence: low. Why",
    heat_level_medium: "Confidence: medium. Why",
    heat_why_few_days: "Fewer than 5 days read: a mild or odd day weighs a lot.",
    heat_why_gaps: "Measurements are missing: less than 80 % of those expected.",
    heat_why_setpoint_not_read: "The setpoint was not recorded: nothing says whether the room is warm enough.",
    heat_why_suspect_temperature: "30 °C or more was read: the head may be covered or badly placed.",
    heat_why_near_radiator: "The temperature is read close to the radiator: the room may be cooler than it seems.",
    heat_why_many_excluded: "Many radiators could not be counted.",
    heat_why_hourly: "Read from hourly averages: short spells fully open do not show, and the lack of heat is underestimated.",
    heat_why_suspect_days: "A suspect day is counted: the boiler was probably off.",
    heat_why_no_sensor: "No room sensor used: the temperature is the head's own.",
    heat_why_no_water: "The water and outdoor temperatures are not known.",
    heat_why_not_verified: "Not checked on site: the confidence is never high without it.",
    heat_why_occupancy: "The occupied days or hours are not known.",
    heat_why_no_valve: "The valve opening was not recorded.",
    heat_why_no_temperature: "The temperature was not recorded.",
    heat_why_not_enough: "Too few measurements: 3 occupied days and 12 hours at least are needed.",
    heat_why_too_few_heads: "Fewer than 3 radiators could be counted.",
    heat_why_other: "Another reason ({code}).",
    tab_journal: "Journal",
    jrn_title: "Journal of adjustments",
    jrn_lead: "Note here what you adjust by hand: the lockshield valve of a radiator, or the heating curve of a circuit. One adjustment at a time per circuit, then a week of normal use: this page then compares the days before with the days after. Nothing is sent to the thermostats, the relays or the boiler.",
    jrn_admin: "Only a Home Assistant administrator can note, correct or delete an adjustment.",
    jrn_new: "Note an adjustment",
    jrn_note_one: "Note an adjustment",
    jrn_note_curve: "Note a change of heating curve",
    jrn_empty: "No adjustment noted yet.",
    jrn_error: "The journal could not be read.",
    jrn_write_error: "This was not saved.",
    jrn_err_file: "The journal file cannot be read, or comes from a newer version of the integration. It is left as it is; the Home Assistant log says why.",
    jrn_err_disk: "Home Assistant could not write to its disk: it may be full or faulty.",
    jrn_err_gone: "This adjustment is no longer in the journal. Refresh the page.",
    jrn_curve_of: "Heating curve, {circuit}",
    jrn_by_hand: "rooms picked by hand",
    jrn_circuit_of: "Circuit: {circuit}",
    jrn_not_noted: "not noted",
    jrn_compare: "Compare before / after",
    jrn_close: "Close the comparison",
    jrn_edit: "Correct",
    jrn_delete: "Delete",
    jrn_confirm_delete: 'Delete "{what}", {when}, from the journal? The note and the summary of the days before will be lost.',
    jrn_form_new: "New adjustment",
    jrn_form_edit: "Correct an adjustment",
    jrn_form_help: "Note it on the same day, and compare within two weeks: after that only hourly averages are left, which are less precise.",
    jrn_what: "What you adjusted",
    jrn_kind_radiator: "A radiator (lockshield valve)",
    jrn_kind_curve: "The heating curve of the circuit (slope)",
    jrn_pick: "Choose…",
    jrn_when: "Date and time of the adjustment",
    jrn_value_before: "Value before",
    jrn_value_after: "Value after",
    jrn_example_turns: "for example: 3 turns",
    jrn_example_slope: "for example: 20",
    jrn_note: "Note (optional)",
    jrn_save: "Save",
    jrn_cancel: "Cancel",
    jrn_no_circuit: 'No boiler relay known. First pick the rooms that receive the same water in the "Balancing" tab, then come back here.',
    jrn_problem_circuit: "Choose the circuit.",
    jrn_problem_radiator: "Choose the radiator.",
    jrn_problem_date: "Give a date and time in the past, from the year 2000 on.",
    jrn_problem_value: "Give the new value.",
    jrn_compare_error: "The comparison could not be made.",
    jrn_same: "Same reading before and after: {reading}",
    jrn_changed: "The reading has changed. Before: {before}. After: {after}.",
    jrn_witness: "Look at the rest of the circuit below as well: if it moved as much, it is probably the weather and not your adjustment.",
    jrn_no_witness: "Milder weather closes the valves and colder weather opens them, exactly as a change of slope does. Compare the weather of both periods yourself.",
    jrn_mixed: "No way to tell which adjustment had which effect.",
    jrn_mixed_text: "Another adjustment of the same circuit falls in the days compared, or on the same day:",
    jrn_early: "Too early to compare.",
    jrn_unknown: "Not known: the comparison is not possible.",
    jrn_weather: "The weather is not corrected.",
    jrn_weather_text: "The weather is not corrected here. This page shows what changed, not why.",
    jrn_before: "Before",
    jrn_after: "After",
    jrn_difference: "Change",
    jrn_side: "{n} occupied days, from {from} to {to}, {start}:00 to {end}:00.",
    jrn_side_one: "1 occupied day, {from}, {start}:00 to {end}:00.",
    jrn_side_none: "no occupied day found.",
    jrn_side_empty: "no whole day since the adjustment.",
    jrn_left_out: "Left out, boiler probably off: {days}.",
    jrn_by_user: "Left out by hand: {days}.",
    jrn_suspect: "Counted, but the boiler may have been off: {days}.",
    jrn_day_itself: "The day of the adjustment is counted on neither side.",
    jrn_cut: "The period was shortened to leave out another adjustment of the circuit.",
    jrn_more: "Days can still be added until {day}.",
    jrn_hourly: "Read from hourly averages on both sides, as the detail is only kept for about {n} days: this is less precise.",
    jrn_table_head: "This radiator",
    jrn_table_witness: "The whole circuit, on the same days",
    jrn_table_circuit: "The circuit",
    jrn_row_temperature: "Temperature",
    jrn_row_setpoint: "Setpoint",
    jrn_row_valve: "Valve, on average",
    jrn_row_full: "Time fully open",
    jrn_row_short: "Time fully open and too cold",
    jrn_row_rise: "Morning warm-up (°C/h)",
    jrn_row_median: "Median valve",
    jrn_row_closed: "Readings nearly closed",
    jrn_row_circuit_full: "Readings fully open",
    jrn_row_cold: "Cold readings",
    jrn_row_short_heads: "Radiators short of heat or late",
    jrn_row_judged: "Radiators counted",
    jrn_points: "pts",
    jrn_days: "Leave days out",
    jrn_days_help: "Untick holidays and unusual days. The choice is kept with this adjustment.",
    jrn_why_weather: "The weather is not corrected.",
    jrn_why_setpoint: "The setpoint is not the same before and after.",
    jrn_why_sensor: "The temperature is not read in the same place before and after (thermostat or room sensor).",
    jrn_why_heads: "The radiators counted are not the same before and after.",
    jrn_why_other: "Another adjustment of the same circuit falls in the days compared.",
    jrn_why_left_out: "Days with every valve open and the rooms cold were left out after the adjustment: boiler off, or not enough heat since the adjustment.",
    jrn_why_early: "At least 3 occupied days are needed after the adjustment; 5 are better.",
    jrn_why_before: "There are not enough days before.",
    jrn_why_after: "There are not enough days after.",
    jrn_err_comparison: "The comparison and the adjustment do not go together. Go back to the comparison and start again.",
    jrn_cmp_from: "From the comparison: {what}",
    jrn_cmp_linked: "Linked to the comparison “{what}”: it will be made again before and after.",
    jrn_cmp_not_linked: "This radiator, or this circuit, is not that of the comparison “{what}”: they will not be linked.",
    jrn_cmp_title: "The comparison that led to it: {what}",
    jrn_cmp_same: "Same finding before and after: {reading}.",
    jrn_cmp_changed: "The finding has changed. Before: {before}. After: {after}.",
    jrn_cmp_before_only: "Before: {before}.",
    jrn_cmp_uneven: "one is short of heat, the other has some to spare",
    jrn_cmp_no_spare: "one is short of heat, the other is better served but has nothing to spare",
    jrn_cmp_short_alike: "heat is lacking, with no clear difference between them",
    jrn_cmp_harmless: "one is better served, the other is not clearly short of heat",
    jrn_cmp_even: "no clear difference",
    jrn_cmp_all_open: "all the valves are wide open",
    jrn_cmp_not_confirmed: "not settled, the two periods do not agree",
    jrn_cmp_setpoints: "setpoints more than 0.5 °C apart, they do not compare",
    jrn_cmp_unknown: "not known",
    jrn_cmp_who: "{reading} (best served: {a}; the other: {b})",
    jrn_cmp_early: "At least 4 occupied days are needed after the adjustment for this comparison, 2 in each period.",
    jrn_cmp_valve: "Valve, on average",
    jrn_cmp_gap: "Gap to the setpoint",
    jrn_cmp_own: "Temperature read by the head",
    jrn_cmp_between: "Between the two",
    jrn_cmp_note: "The radiators are those of the day it was noted, the same on both sides.",
    jrn_cmp_sign: "“Between the two”: {a} minus {b}.",
    jrn_cmp_left_out: "Not read on one side, so left out of both: {names}.",
    jrn_why_heads_left_out: "Radiators of this comparison could not be read on one side.",
    jrn_why_volumes: "These radiators are no longer grouped the same way. The figures still follow the grouping of the day it was noted.",
    jrn_why_volumes_file: "The places you defined cannot be read: nothing says whether the grouping has changed since.",
    // Panneau (vue d'ensemble)
    panel_title: "Danfoss Ally — Building",
    panel_menu: "Menu",
    panel_read_at: "State read from Home Assistant: {when}",
    panel_read_failed: "The latest read failed or came back empty: this earlier state stays shown.",
    overview_unavailable: "Fleet overview unavailable (the integration may not expose it yet).",
    troubles_title: "To check: {n}",
    troubles_more: "{n} more",
    trouble_relay: "boiler relay offline",
    trouble_relay_effect: "The call for heat may not reach the boiler.",
    trouble_head: "thermostat offline",
    trouble_since: "since {date}",
    trouble_since_least: "since at least {date}",
    trouble_gateway: "gateway offline",
    trouble_sensor: "room sensor offline",
    trouble_heads_faults: "thermostats with a fault: {n}",
    room_sensor_offline: "Sensor offline",
    fleet_rooms: "Rooms",
    fleet_rooms_one: "Room",
    fleet_heads: "Thermostats",
    fleet_heads_one: "Thermostat",
    fleet_gateways: "Gateways",
    fleet_gateways_one: "Gateway",
    fleet_offline: "Offline",
    fleet_low_battery: "Low battery",
    fleet_heating: "Calling for heat",
    valve_exercise: "Valve exercise",
    fleet_faults: "Faults",
    fleet_faults_one: "Fault",
    fleet_relays_on: "Relays on",
    fleet_relays_on_one: "Relay on",
    holiday_active: "Holiday",
    holiday_some: "Holiday {n}",
    holiday_until: "until {date}",
    gateway_online: "{n} online",
    rooms_linked: "{n} linked rooms",
    rooms_linked_one: "{n} linked room",
    relay_offline: "Offline",
    relay_on: "On",
    relay_off: "Off",
    room_offline_n: "{n} offline",
    room_low_battery_n: "{n} low batteries",
    room_low_battery_n_one: "{n} low battery",
    room_faults_n: "{n} faults",
    room_faults_n_one: "{n} fault",
    room_calling: "Calling for heat",
    room_window: "Window open",
    room_window_blind_n: "Open window not detected by {n} of {total} heads",
    room_ok: "OK",
    room_single_head: "Single head, no group",
    room_named_after_head: "Room not found in the app: head's name",
    room_app_name: "Other name in the app: {name}",
    // --- Carte par zone, autres zones du panneau (§8.3) ---
    pick_area: "Area (any thermostat)",
    allow_foreign_writes: "Allow setpoint changes on thermostats of other integrations",
    allow_foreign_writes_hint: "Off by default: those thermostats are then read only. Administrators only, and never for a Danfoss Ally head seen through another integration.",
    pick_hint: "Pick a Danfoss Ally room, or a Home Assistant area to show every thermostat in it.",
    areas_unavailable: "No area holds a thermostat.",
    unknown_area: "Unknown area ({id})",
    area_ally_room: "Danfoss Ally room: {name}",
    area_climates: "Thermostats",
    area_other_climates: "Other thermostats in this area",
    area_no_climate: "No thermostat in this area.",
    area_ally_climate: "Danfoss Ally: set from its room card",
    climate_write_failed: "{name}: the setpoint could not be sent",
    head_heat_required: "Heat required",
    head_linkquality: "Link quality {value}",
    humidity: "{value} %",
    area_room_sensor: "Room sensor",
    area_room_sensors: "Average of {n} room sensors",
    area_room_sensors_range: "Average of {n} room sensors ({min}–{max} °C)",
    head_external_sensor: "Regulates on an external room sensor ({value})",
    head_external_note: "External room sensor · head's own reading {head}",
    action_heating: "Heating",
    action_preheating: "Preheating",
    action_idle: "Idle",
    action_off: "Off",
    panel_other_areas: "Other thermostats by area",
    panel_other_areas_hint: "Climate entities of other integrations, grouped by Home Assistant area. Read only.",
    panel_show_other_areas: "Other areas",
    panel_no_other_areas: "No area holds a thermostat of another integration.",
    nav_breadcrumb: "Breadcrumb",
    nav_building: "Building",
    nav_heads_n: "{n} thermostats",
    nav_heads_n_one: "{n} thermostat",
    nav_room_not_found: "This room is no longer in the fleet overview.",
    nav_single_head_note: "This room has a single thermostat and no schedule group: it has no room-level setting. Its settings are those of the thermostat.",
    nav_element_not_found: "This element is no longer in the fleet overview.",
    el_elements: "Thermostats and sensors",
    el_gateways: "Gateways",
    el_kind_head: "Thermostat",
    el_kind_sensor: "Room sensor",
    el_temperature: "{value} °C",
    el_humidity: "Humidity {value}%",
    el_kind_relay: "Boiler relay",
    el_relay_rooms: "Rooms driving this relay",
    relay_rooms_all: "Rooms of this relay",
    relay_room_linked: "Linked",
    relay_room_unlinked: "Not linked",
    relay_room_link: "Link",
    relay_room_unlink: "Unlink",
    relay_room_pending: "Awaiting the bridge…",
    relay_room_last: "Last linked room: unlink it in the Danfoss app",
    relay_rooms_read_only: "Read-only: the bridge does not accept room changes for this relay (add-on option relay_links_writes), or you are not an administrator.",
    relay_rooms_warning: "Warning: linking or unlinking a room changes the boiler's heat demand. A linked room that asks for heat switches the boiler on.",
    relay_rooms_confirm_link: "Link “{room}” to “{relay}”? When this room asks for heat, the boiler will be switched on.",
    relay_rooms_confirm_unlink: "Unlink “{room}” from “{relay}”? This room will no longer switch the boiler on.",
    relay_rooms_error: "Not sent: {message}",
    sensor_room_title: "Danfoss room",
    sensor_room_none: "In no room",
    sensor_room_read_only: "Read-only: the bridge does not accept a room change for this sensor (add-on option sensor_rooms_writes), or you are not an administrator.",
    sensor_room_warning: "Warning: a sensor in a room becomes that room's reference measurement in Danfoss Ally: the room's heads may then regulate on it.",
    sensor_room_choose: "Choose a room…",
    sensor_room_assign: "Put in this room",
    sensor_room_move: "Move to this room",
    sensor_room_remove: "Take out of this room",
    sensor_room_no_choice: "Every room of this home already holds a sensor.",
    sensor_room_confirm_assign: "Put “{sensor}” in “{room}”? The heads of “{room}” may then regulate on this sensor.",
    sensor_room_confirm_remove: "Take “{sensor}” out of “{room}”? The heads of “{room}” will no longer use it as their reference.",
    sensor_room_confirm_move: "Move “{sensor}” from “{from}” to “{room}”? It is taken out of “{from}” first (its heads stop using it), then put in “{room}” (its heads may then regulate on it). If the second step fails the sensor stays in no room.",
    sensor_room_timeout: "The bridge has not confirmed the change yet. The page shows what it last read; refresh later.",
    relay_rooms_timeout: "The bridge has not confirmed the change yet. The list shows what it last read; refresh later.",
    el_kind_gateway: "Gateway",
    el_state: "State",
    el_room_entities: "Room entities",
    el_group_controls: "Controls and readings",
    el_group_config: "Settings",
    el_group_diagnostic: "Diagnostics",
    el_entities_hint: "Select a line to open it in Home Assistant. A setting is changed there, through its own entity; an unavailable one cannot be changed.",
    el_no_device: "No Home Assistant device matches this element: there is nothing to configure here.",
    el_no_entities: "This device has no visible entity.",
    el_unavailable: "Unavailable",
    el_window_closed: "Window closed",
    el_heat_request: "Calling for heat",
    el_no_heat_request: "Not calling for heat",
    el_carries: "Carries {heads} and {relays}",
    el_relays_n: "{n} relays",
    el_relays_n_one: "{n} relay",
    area_heating_n: "{n} heating"
  },
  fr: {
    card_name: "Danfoss Ally — Programme",
    card_description: "Programme hebdomadaire d'une pièce Danfoss Ally (cloud). Carte minimale — l'édition viendra plus tard.",
    no_room: "Aucune pièce choisie",
    unknown_room: "Pièce inconnue ({id})",
    loading: "Chargement…",
    version: "Version {version}",
    reload_available: "Une nouvelle version de la carte est disponible.",
    reload: "Recharger",
    pick_room: "Pièce",
    rooms_unavailable: "Liste des pièces indisponible (l'intégration ne l'expose peut-être pas encore).",
    read_only: "Lecture seule (pas administrateur).",
    comfort: "Confort",
    setback: "Réduit",
    refresh: "Actualiser",
    last_read: "Dernière lecture {when}",
    never_read: "Pas encore lu",
    schedule_unavailable: "Programme indisponible (pas encore exposé par l'intégration).",
    setback_all_day: "Réduit toute la journée",
    heads_heading: "Têtes",
    heads_none: "Aucune tête dans cette pièce.",
    head_online: "En ligne",
    head_offline: "Hors ligne",
    head_schedule_on: "Programme actif",
    head_schedule_off: "Ne suit pas le programme",
    head_inconsistent: "Incohérente (restée en manuel)",
    head_mounting: "Mode montage (ne régule pas)",
    day_mon: "Lun",
    day_tue: "Mar",
    day_wed: "Mer",
    day_thu: "Jeu",
    day_fri: "Ven",
    day_sat: "Sam",
    day_sun: "Dim",
    range_label: "Confort {start}–{end}",
    degree: "{value} °C",
    setpoint_requested: "Demandé : {value}. Pas encore relu.",
    // --- Lot 5 : édition ---
    edit: "Modifier",
    cancel: "Annuler",
    save: "Enregistrer",
    saving: "Enregistrement…",
    discard: "Annuler les modifications",
    add_range: "Ajouter une plage",
    delete_range: "Supprimer cette plage",
    range_start: "Début",
    range_end: "Fin",
    transitions_count: "{n} / {max}",
    transitions_aria: "{day} : {n} transitions sur {max}",
    transitions_aria_one: "{day} : {n} transition sur {max}",
    transitions_label: "transitions",
    midnight_note: "La tête abandonne la transition de minuit et garde, jusqu'à la première plage, la consigne de la veille au soir.",
    copy_day: "Copier vers…",
    copy_apply: "Copier",
    copy_cancel: "Fermer",
    copy_heading: "Copier {day} vers :",
    copy_select_all: "Tous les jours",
    no_changes: "Aucune modification à enregistrer.",
    save_blocked: "Corrigez les jours invalides avant d'enregistrer.",
    unsaved_hint: "Modifications non enregistrées — enregistrez ou annulez.",
    leave_confirm: "Abandonner les modifications non enregistrées du programme ?",
    leave_saving: "Le programme est en cours d'envoi. Partir ne l'arrête pas, et vous ne verrez peut-être pas s'il a réussi. Partir quand même ?",
    beforeunload: "Des modifications du programme ne sont pas enregistrées.",
    // Erreurs (contrat §5.4)
    err_invalid_time: "Heure invalide",
    err_empty_or_reversed: "Plage vide ou inversée",
    err_overlap: "Plages qui se chevauchent",
    err_too_many_transitions: "Trop de transitions (max {max})",
    err_unknown_target: "Pièce inconnue",
    err_grouped_device: "Tête groupée : visez sa pièce",
    err_not_admin: "Vous n'êtes pas administrateur",
    err_cloud_refused: "Le cloud a refusé la modification",
    err_session_expired: "Session expirée, réessayez dans un instant",
    err_unknown: "La modification n'a pas pu être envoyée",
    // Suivi du lot
    job_heading: "Dernier envoi",
    job_status_sent: "Envoyé au cloud",
    job_status_applied: "Appliqué sur toutes les têtes",
    job_status_partial: "Appliqué sur une partie des têtes",
    job_status_unverified: "Envoyé (non vérifié)",
    job_status_failed: "Refusé par le cloud",
    head_job_pending: "En attente",
    head_job_applied: "Appliqué",
    head_job_mismatch: "Différent",
    head_job_unreachable: "Injoignable",
    head_job_unverified: "Non vérifié",
    // Retour au programme (R4)
    restore_schedule: "Revenir au programme",
    restore_hint: "Une tête ne suit plus son programme.",
    restore_done: "Retour au programme envoyé.",
    // --- Axe D : carte pièce + panneau ---
    room_card_name: "Danfoss Ally — Pièce",
    room_card_description: "Une pièce Danfoss Ally d'un coup d'œil : climat, programme, têtes et actions.",
    current_temp: "Actuel {value}",
    setpoint_label: "Consigne {value}",
    mode_label: "Mode {mode}",
    mode_at_home: "Confort",
    mode_leaving_home: "Réduit",
    mode_manual: "Manuel",
    mode_pause: "Pause",
    mode_holiday: "Vacances",
    mode_schedule: "Programme",
    reading_temperature: "Température",
    reading_valve_opening: "Ouverture de vanne",
    reading_window: "Fenêtre",
    reading_window_open: "Ouverte",
    reading_window_closed: "Fermée",
    reading_battery: "Batterie",
    reading_heat_required: "Demande de chauffe",
    warmer: "Plus chaud",
    cooler: "Plus froid",
    edit_schedule: "Modifier le programme",
    setpoint_readonly: "Consigne définie par le programme ou le thermostat.",
    head_battery: "Batterie {value} %",
    head_valve: "Vanne {value} %",
    head_window_open: "Fenêtre ouverte",
    head_window_blind: "Fenêtre ouverte non détectée",
    head_window_blind_why: "Détection coupée, ou mode « radiateur couvert » (sonde de pièce) : la tête ne détecte pas une fenêtre ouverte.",
    head_low_battery: "Batterie faible",
    head_child_lock: "Verrouillage enfant",
    head_fault: "Défaut {code}",
    // Panneau (vue d'ensemble)
    // Onglets du panneau et historique d'une pièce
    tabs_label: "Onglets du panneau",
    tab_building: "Bâtiment",
    room_previous: "Pièce précédente : {name}",
    room_next: "Pièce suivante : {name}",
    room_schedule_title: "Consignes et programme",
    schedule_read: "Programme lu le {when}",
    hist_title: "Historique",
    hist_more: "Vannes, demande de chauffe et relais",
    hist_period: "Période",
    hist_day: "Jour",
    hist_days_n: "{n} jours",
    hist_previous: "Période précédente",
    hist_next: "Période suivante",
    hist_no_rooms: "Aucune pièce à montrer.",
    hist_loading: "Lecture de l'historique…",
    hist_reading: "Lecture de la période",
    hist_read_sensor: "La sonde de pièce a lu {mean} en moyenne, de {min} à {max}.",
    hist_read_heads: "Les têtes ont lu {mean} en moyenne, de {min} à {max}.",
    hist_read_below: "La température était à plus de {margin} sous la consigne {share} du temps.",
    hist_read_valve: "Les vannes étaient ouvertes à {mean} en moyenne.",
    hist_read_full: "Au moins une vanne était à {full} ou plus {share} du temps.",
    hist_read_relay: "Le relais de chaudière était en marche {share} du temps.",
    hist_read_nothing: "Pas assez de mesures sur cette période pour conclure.",
    hist_read_caveat: "Parts calculées sur le temps mesuré. Ce sont des constats, pas leur cause.",
    hist_read_hourly: "Au-delà de 3 jours, les parts de la température et des vannes viennent de moyennes horaires.",
    hist_missing: "Non mesuré : {list}.",
    hist_gaps: "Mesures incomplètes (la moins complète de chaque sorte) : {list}.",
    hist_gap_item: "{name} ({share} de la période)",
    hist_temperature: "Température ({unit})",
    hist_valve: "Ouverture des vannes (%)",
    hist_demand: "Demande de chauffe",
    hist_relay: "Relais de chaudière",
    hist_setpoint: "Consigne de la pièce",
    hist_sensor: "Sonde de pièce",
    hist_no_sensor: "Aucune sonde connue pour cette pièce.",
    hist_no_relay: "Aucun relais lié connu pour cette pièce.",
    hist_on: "Marche",
    hist_off: "Arrêt",
    hist_unknown: "Pas de mesure",
    hist_status_no_entity: "{name} : mesure absente de Home Assistant.",
    hist_status_empty: "{name} : rien d'enregistré sur cette période.",
    hist_status_error: "{name} : l'historique n'a pas pu être lu.",
    hist_hourly: "Moyennes horaires des statistiques longues ; les pointes courtes sont lissées.",
    hist_recent_only: "La consigne, la demande de chauffe et le relais n'ont pas de statistiques longues : ils ne remontent pas plus loin que l'historique de Home Assistant.",
    hist_head_note: "Une tête mesure près du radiateur : elle lit plus chaud que la pièce pendant la chauffe.",
    hist_table: "Chiffres de la période",
    hist_col_series: "Mesure",
    hist_col_mean: "Moyenne",
    hist_col_min: "Mini",
    hist_col_max: "Maxi",
    hist_col_on: "Marche",
    hist_col_coverage: "Mesuré",
    hist_chart_aria: "{title}. Les flèches gauche et droite déplacent le curseur.",
    // Onglets « Équilibrage » et « Loi d'eau »
    tab_balancing: "Équilibrage",
    tab_curve: "Loi d'eau",
    heat_bal_title: "Équilibrage par comparaison",
    heat_bal_lead: "Équilibrer, c'est comparer : quel radiateur d'une pièce chauffe plus qu'un autre, quel lieu a de la marge pour un autre. Deux périodes sont comparées, pour qu'un écart passager ne compte pas. Cet écran montre et explique ; vous décidez, il ne règle rien.",
    heat_cmp_title: "À regarder",
    heat_cmp_inside: "{room} : ses radiateurs",
    heat_cmp_more: "En voir {n} de plus",
    heat_cmp_none: "Aucun des radiateurs comparés ne manque de chaleur sur les deux périodes : rien à régler.",
    heat_cmp_none_sometimes: "Pas de comparaison à proposer, mais des radiateurs manquent de chaleur par moments, montent en retard ou ne semblent pas chauffer ou suivre leur consigne : voir « Radiateur par radiateur », plus bas.",
    heat_cmp_missing: "{n} radiateurs n'ont pas pu être comparés : pas assez de mesures.",
    heat_cmp_missing_one: "{n} radiateur n'a pas pu être comparé : pas assez de mesures.",
    heat_neck_title: "Manquent de chaleur pendant que les autres ont de la marge :",
    heat_neck_clear: "{name} : la plupart du temps ({share}), {n} jours sur {days}.",
    heat_neck_sometimes: "{name} : par moments ({share} du temps), {n} jours sur {days}.",
    heat_neck_text: "À regarder avant de toucher à la loi d'eau : une eau plus chaude pour tous ne ferait que compenser ces lieux. Vérifiez le radiateur, son té de réglage, et si une porte ou une fenêtre reste ouverte.",
    heat_neck_text_cold: "Tout le circuit manque aussi de chaleur, mais ces lieux en manquent même quand les autres ont de la marge. Vérifiez le radiateur, son té de réglage, et si une porte ou une fenêtre reste ouverte.",
    heat_curve_necks: "Lieux qui manquent de chaleur pendant que la plupart des autres ont de la marge : {n}. Regardez-les avant de changer la loi d'eau.",
    heat_cmp_alone: "Manquent de chaleur, et aucun lieu voisin n'a été trouvé avec de la marge : {names}. Vérifiez d'abord le radiateur sur place ; vous pouvez aussi les comparer vous-même à un autre lieu.",
    heat_cmp_pick: "Comparer",
    heat_cmp_pick_room: "choisir une pièce",
    heat_cmp_with: "avec",
    heat_cmp_own: "ses radiateurs entre eux",
    heat_cmp_period: "{from} au {to}",
    heat_cmp_metric_valve: "Ouverture moyenne de la vanne, aux heures d'occupation. Pour la même chaleur, le moins ouvert est le mieux servi.",
    heat_cmp_metric_head: "Température lue par chaque tête, près de son radiateur. Une sonde de pièce sert ici, l'écart à la consigne ne les distingue donc pas : la tête la plus chaude est sans doute sur le radiateur qui chauffe le plus.",
    heat_cmp_not_read: "pas assez de mesures",
    heat_cmp_gap: "{gap} par rapport à la consigne ({setpoint})",
    heat_cmp_uneven: "{b} manque de chaleur, alors que {a} a de la marge. C'est le cas sur les deux périodes.",
    heat_cmp_uneven_sensor: "{b} semble chauffer le moins et {a} le plus, et il y manque de la chaleur. C'est le cas sur les deux périodes.",
    heat_cmp_no_spare: "{b} manque de chaleur. {a} est mieux servi, mais n'a pas de marge à céder.",
    heat_cmp_no_spare_sensor: "Il manque de la chaleur ici. {b} semble chauffer moins que {a}, mais {a} n'a pas de marge à céder : ne le freinez pas.",
    heat_cmp_short_alike: "Il manque de la chaleur ici, et aucun écart entre eux ne se voit sur les deux périodes. Rien n'indique que les équilibrer entre eux aiderait.",
    heat_cmp_harmless: "Rien à équilibrer entre eux. {a} est mieux servi, mais {b} tient sa consigne ou sa vanne peut encore s'ouvrir.",
    heat_cmp_harmless_sensor: "Rien à équilibrer entre eux. {a} semble chauffer plus que {b}, mais il n'y manque pas nettement de chaleur.",
    heat_cmp_even: "Rien à régler entre eux : pas d'écart net.",
    heat_cmp_all_open: "Toutes les vannes sont grandes ouvertes : les comparer n'apprend rien. Comparez avec un autre lieu.",
    heat_cmp_not_confirmed: "Pas encore sûr : ce que montre une période, l'autre ne le confirme pas. Attendez avant de toucher à quoi que ce soit.",
    heat_cmp_setpoints: "Les consignes ont plus de 0,5 °C d'écart : ils ne se comparent pas.",
    heat_cmp_unknown: "Rien à comparer pour l'instant. Il faut deux radiateurs ou lieux chauffés, avec pour chacun la consigne et deux jours occupés dans chacune des deux périodes.",
    heat_cmp_todo: "À faire, dans cet ordre",
    heat_cmp_doubt_cold: "{b} est à 2 °C ou plus sous sa consigne : cherchez d'abord une fenêtre ouverte, une extraction d'air ou un radiateur qui reste froid.",
    heat_cmp_doubt_sources: "{a} est mesuré près de ses radiateurs, au moins en partie, et {b} par une sonde de pièce : {a} est peut-être plus frais qu'affiché. Vérifiez au thermomètre avant de conclure.",
    heat_cmp_doubt_head: "Une tête a lu 30 °C ou plus : vérifiez qu'elle n'est ni couverte ni mal placée. Elle peut fausser cette comparaison.",
    heat_cmp_step_check: "Sur {b} : fenêtre ouverte, tête couverte, air dans le radiateur, té pas ouvert en grand.",
    heat_cmp_step_check_all: "Sur place : fenêtre ouverte, tête couverte, air dans le radiateur, té pas ouvert en grand.",
    heat_cmp_step_touch: "Touchez les deux pendant la chauffe : {b} doit être nettement moins chaud que {a}. Sinon, le débit n'est pas en cause.",
    heat_cmp_step_pipes: "Vérifiez que les deux sont sur la même tuyauterie : cet écran ne le sait pas. Sinon, freiner l'un n'aide guère l'autre.",
    heat_cmp_step_throttle: "Ensuite seulement, fermez un peu le té de {a} (un seul radiateur), en notant sa position de départ.",
    heat_cmp_step_throttle_room: "Ensuite seulement, fermez un peu le té d'un seul radiateur de {a}, en notant sa position de départ. Comparez d'abord ses radiateurs entre eux, pour en choisir un bien servi.",
    heat_cmp_step_wait: "Notez-le dans le journal, attendez une semaine d'usage normal, puis ouvrez-y « Comparer avant / après » : cette même comparaison y est refaite.",
    heat_cmp_step_elsewhere: "Si vous ne trouvez rien, comparez avec un autre lieu, qui a de la marge.",
    heat_cmp_note: "Noter un réglage sur {a}",
    heat_vol_rest: "{name} (le reste)",
    heat_vol_title: "Des radiateurs qui ne partagent pas le même air ?",
    heat_vol_help: "Une pièce Danfoss peut réunir plusieurs lieux (sanitaires, étages d'un escalier), et plusieurs pièces peuvent partager le même air. Dites ici quels radiateurs vont ensemble : les comparaisons suivent. Rien ne change dans les pièces Danfoss, leurs programmes ou les têtes.",
    heat_vol_admin: "Seul un administrateur de Home Assistant peut le changer.",
    heat_vol_new: "Regrouper des radiateurs",
    heat_vol_change: "Modifier « {name} »",
    heat_vol_delete: "Défaire « {name} »",
    heat_vol_reset: "Revenir aux pièces Danfoss pour ce circuit",
    heat_vol_confirm_delete: "Défaire « {name} » ? Dans les comparaisons, ses radiateurs reviennent dans leur pièce Danfoss.",
    heat_vol_confirm_reset: "Défaire tous les regroupements de ce circuit ({names}) ? Les comparaisons suivront de nouveau les pièces Danfoss.",
    heat_vol_name: "Nom du lieu",
    heat_vol_example: "par exemple : sanitaires garçons",
    heat_vol_heads: "Radiateurs qui partagent le même air",
    heat_vol_others: "Autres pièces du circuit",
    heat_vol_in: "aujourd'hui dans « {name} »",
    heat_vol_gone: "Plus dans ce circuit",
    heat_vol_none: "Cochez au moins un radiateur.",
    heat_vol_absent: "« {name} » a aussi des radiateurs que ce circuit n'a plus, donc non comparés : {names}.",
    heat_vol_moved: "Ont changé de pièce Danfoss depuis que « {name} » a été défini, et y restent comparés : {names}.",
    heat_vol_lost: "Plus aucun radiateur de « {name} » n'est connu : {names}.",
    heat_vol_unavailable: "Les lieux que vous avez définis n'ont pas pu être lus : les comparaisons suivent les pièces Danfoss.",
    heat_vol_err_file: "Le fichier des lieux que vous avez définis est illisible, ou vient d'une version plus récente de l'intégration. Il est laissé tel quel ; le journal de Home Assistant dit pourquoi.",
    heat_vol_err_gone: "Ce regroupement n'existe plus. Actualisez la page.",
    heat_vol_err_name: "Donnez-lui un nom.",
    heat_vol_err_taken: "Une pièce ou un autre lieu de ce circuit porte déjà ce nom.",
    heat_help_title: "Reconnaître la cause, et quoi faire avant de tourner un té",
    heat_curve_title: "Loi d'eau d'un circuit",
    heat_curve_lead: "L'eau est-elle trop chaude, ou pas assez ? La réponse vient de ce que font les vannes. Cet écran donne un sens de réglage, jamais une valeur de pente.",
    heat_circuit: "Circuit",
    heat_circuit_n: "{name} ({n} pièces)",
    heat_circuit_n_one: "{name} ({n} pièce)",
    heat_by_hand: "Choisir les pièces à la main",
    heat_no_relay: "Aucun relais de chaudière connu ici. Choisissez des pièces qui reçoivent la même eau.",
    heat_no_rooms: "Aucun radiateur connu pour ce relais.",
    heat_unresolved: "Pièces liées au relais dont les radiateurs n'ont pas été retrouvés, donc non comptées : {names}.",
    heat_rooms_n: "Pièces choisies : {n}",
    heat_rooms_help: "Choisissez seulement des pièces du même circuit de chauffage, sinon la comparaison n'a pas de sens. Trois radiateurs au moins.",
    heat_analyse: "Analyser ces pièces",
    heat_loading: "Lecture de l'historique des radiateurs… Cela peut être long.",
    heat_error: "L'analyse n'a pas pu se faire.",
    heat_retry: "Réessayer",
    heat_err_old: "L'intégration en service dans Home Assistant est plus ancienne que cet écran. Redémarrez Home Assistant après la mise à jour, puis rechargez la page.",
    heat_err_rights: "Votre compte Home Assistant n'a pas le droit de lire ces données. Demandez à un administrateur.",
    heat_err_recorder: "L'historique de Home Assistant (intégration recorder) ne fonctionne pas : il n'y a rien à analyser.",
    heat_err_period: "Les jours ou les heures choisis sont refusés : seulement des jours passés, de 35 jours au plus, et une fin après le début.",
    heat_err_target: "Le circuit ou une des pièces est introuvable. Actualisez la page et choisissez de nouveau.",
    heat_err_other: "Home Assistant n'a pas répondu comme prévu. Son journal peut dire pourquoi.",
    heat_window: "{n} jours retenus, du {from} au {to}, de {start} h à {end} h. Changer les jours ou les heures",
    heat_window_one: "1 jour retenu, {from}, de {start} h à {end} h. Changer les jours ou les heures",
    heat_settings: "Jours et heures",
    heat_source_setpoints: "Les jours et heures d'occupation sont trouvés dans les consignes des pièces. Décochez les congés et les jours où la chaudière était arrêtée.",
    heat_source_given: "Des jours ou des heures ont été choisis à la main.",
    heat_kept: "Home Assistant ne garde le détail que {n} jours : les jours plus anciens n'ont pas pu être lus. Les moyennes par heure remontent plus loin.",
    heat_kept_hour: "Au-delà de {n} jours, les consignes ne sont connues que depuis l'installation des capteurs « Consigne active » : les jours d'avant ne sont pas jugés.",
    heat_days: "Jours à utiliser",
    heat_weekdays: "Cocher du lundi au vendredi",
    heat_hours: "Heures d'occupation",
    heat_from: "De",
    heat_to: "à",
    heat_hour: "{h} h",
    heat_hour_auto: "trouvée seule",
    heat_ready: "Pièces prêtes à",
    heat_ready_help: "Heure où les pièces doivent être chaudes le matin. Avec elle, les matins sont contrôlés avant de conseiller une pente plus basse.",
    heat_ready_kept: "Home Assistant la garde, pour tous les circuits et tous les appareils.",
    heat_ready_apply: "Appuyez sur « Appliquer » pour que Home Assistant garde ce choix, pour tous les circuits et tous les appareils.",
    heat_ready_visit: "Un changement fait ici vaut pour cette visite seulement.",
    heat_curve_hot_day: "L'eau a de la marge en journée, mais pas le matin.",
    heat_curve_hot_day_text: "En journée, peu de vannes sont à fond. Mais à l'heure où les pièces doivent être prêtes, trop de vannes sont encore à fond ou trop de pièces sont froides. Ne baissez pas la pente pour l'instant. Regardez d'abord l'heure de début de la relance, et l'eau pendant la nuit.",
    heat_morning: "Le matin, à partir de {time} : {full} des relevés à fond, {cold} froids. Matins sans marge : {tight} sur {n}.",
    heat_morning_none: "Le matin, à partir de {time} : pas assez de radiateurs lus à leur consigne de confort.",
    heat_morning_unset: "Le matin n'est pas contrôlé. Avant de baisser la pente, donnez l'heure où les pièces doivent être prêtes, dans les réglages des jours et des heures ci-dessus.",
    heat_check_late: "la chaleur arrive, mais tard. Voyez d'abord si le chauffage démarre assez tôt avant l'occupation ; comparez ensuite avec une pièce prête à l'heure.",
    heat_check_dead_title: "Ne semble pas chauffer :",
    heat_check_dead: "vanne à fond pendant deux heures, la pièce n'a pas monté alors que d'autres montaient, {n} jours sur les {days} où l'on pouvait le voir. Cherchez de l'air dans le radiateur, un pointeau de vanne bloqué ou un té fermé. Une porte ou une fenêtre souvent ouverte donne le même signe.",
    heat_check_reg_title: "À regarder, la tête ne semble pas suivre sa consigne :",
    heat_check_reg_open: "vanne à moitié ouverte ou plus alors qu'il faisait au moins 1 °C de trop, {n} jours sur les {days} jugés. Voyez d'abord si la tête est couverte ou mal placée, puis une chaleur venue d'ailleurs, une vanne bloquée ouverte, et la consigne.",
    heat_check_reg_closed: "vanne presque fermée alors qu'il manquait au moins 1 °C, {n} jours sur les {days} jugés. Voyez d'abord une fenêtre ou une porte ouverte, ou détectée à tort par la tête, puis un pointeau de vanne bloqué ou une tête mal montée.",
    heat_check_reg_both: "L'inverse a aussi été vu, à d'autres moments.",
    heat_check_reg_sensor: "Jugé avec la sonde de pièce : confiance moyenne.",
    heat_check_reg_head: "Jugé sur ce que lit la tête elle-même, près du radiateur : confiance faible.",
    heat_reg_unknown: "Pour {n} radiateurs, rien ne dit si la tête suit sa consigne : trop peu de mesures, tête couverte, sonde de pièce sans historique ou moyennes par heure.",
    heat_check_calibration_title: "Calibration de la vanne :",
    heat_check_calibration: "la tête dit ne pas connaître la course de sa vanne, son ouverture n'est donc pas fiable. Vérifiez que la tête est bien fixée et laissez-la finir son adaptation, chauffage en marche, avant de toucher au té.",
    heat_why_calibration: "La tête dit aujourd'hui ne pas connaître la course de sa vanne : l'ouverture lue est peut-être fausse.",
    heat_why_morning: "Le matin n'a pas été contrôlé : heure non donnée, ou moins de trois matins lus.",
    heat_step: "Détail",
    heat_step_15min: "Toutes les 15 minutes (conseillé)",
    heat_step_hour: "Moyennes par heure : moins précis",
    heat_apply: "Appliquer",
    heat_auto: "Revenir à l'automatique",
    heat_problem_days: "Cochez au moins un jour.",
    heat_problem_hours_needed: "Donnez les heures d'occupation : elles n'ont pas pu être trouvées.",
    heat_problem_hours_pair: "Donnez le début et la fin, ou aucun des deux.",
    heat_problem_hours_order: "La fin doit venir après le début.",
    heat_no_occupancy: "Je ne sais pas quand ces pièces sont occupées.",
    heat_no_occupancy_help: "Les consignes enregistrées ne le montrent pas : aucune consigne, ou la même jour et nuit. Cochez les jours et donnez les heures ci-dessous : sans cela, rien ne peut être lu.",
    heat_suspect: "jour suspect",
    heat_suspect_title: "Jour suspect : {days}",
    heat_suspect_text: "Presque toutes les vannes étaient à fond et presque toutes les pièces froides : la chaudière était sans doute arrêtée. Un tel jour fausse les chiffres.",
    heat_suspect_exclude: "Écarter et refaire l'analyse",
    heat_left_out_title: "Jour écarté : {days}",
    heat_left_out_text: "Presque toutes les vannes étaient à fond et presque toutes les pièces froides : la chaudière était sans doute arrêtée. Ce jour n'est pas compté dans les chiffres.",
    heat_left_out_count: "Le compter quand même",
    heat_bal_everywhere: "Tout le circuit manque de chaleur : voyez d'abord",
    heat_read_short_net: "Manque net de chaleur",
    heat_read_short_sometimes: "Manque de chaleur par moments",
    heat_read_catching_up: "En retard : froid, mais il monte",
    heat_read_always_open: "Toujours à fond, sans manque constaté",
    heat_read_closed: "Presque toujours fermé, consigne non lue",
    heat_read_well_served: "Servi largement",
    heat_read_normal: "Normal",
    heat_read_not_heated: "Pièce maintenue hors gel, non chauffée",
    heat_read_unknown: "On ne sait pas : données insuffisantes",
    heat_table_title: "Radiateur par radiateur",
    heat_table_order: "Par pièce : d'abord celles qui manquent de chaleur, le plus de degrés manquants en haut. Celles sans mesure fiable viennent après.",
    heat_missing: "Il manque {value}",
    heat_missing_unknown: "Manque de chaleur, mais les degrés manquants ne sont pas fiables",
    heat_col_radiator: "Radiateur",
    heat_col_reading: "Lecture",
    heat_col_setpoint: "Consigne",
    heat_col_measured: "Mesuré",
    heat_col_valve: "Vanne",
    heat_col_full: "À fond",
    heat_col_rise: "Montée",
    heat_open_room: "Ouvrir {room}",
    heat_rise_none: "pas assez de matins",
    heat_rise_mornings: "{n} matins",
    heat_rise_mornings_one: "{n} matin",
    heat_rise_unchecked: "(demande chaudière non vérifiée)",
    heat_rise_median: "Montée : vitesse de réchauffage le matin, vanne grande ouverte. Médiane du circuit : {value}. Un radiateur bien plus lent mérite une visite.",
    heat_to_check: "À vérifier sur place :",
    heat_check_short: "fenêtre ouverte, tête couverte, air dans le radiateur ; puis le débit ou la taille du radiateur (voir « Reconnaître la cause », au-dessus du tableau).",
    heat_check_always_open: "consigne et mode de la tête, tête couverte ou mal placée, vanne qui ne ferme pas. Ne touchez pas au té avant.",
    heat_check_closed: "consigne et mode de la tête : cette pièce doit-elle être chauffée ?",
    heat_check_throttle: "d'autres radiateurs manquent de chaleur, et celui-ci est servi largement. Comparez-les plus haut avant de toucher à son té.",
    heat_cause_title: "Reconnaître la cause d'un manque de chaleur",
    heat_cause_text: "Touchez le radiateur pendant qu'il chauffe, vanne ouverte :",
    heat_cause_1: "entrée tiède : pas assez de débit. Té ou corps de vanne trop fermé, ou bout de ligne ;",
    heat_cause_2: "entrée et sortie chaudes, mais pièce froide : radiateur trop petit, ou pièce qui perd beaucoup de chaleur ;",
    heat_cause_3: "chaud en bas, froid en haut : air à purger.",
    heat_method_title: "Avant de tourner un té",
    heat_method_1: "Écartez les causes simples : fenêtre, tête couverte, air dans le radiateur.",
    heat_method_2: "Comptez et notez le nombre de tours jusqu'à la fermeture, pour pouvoir revenir en arrière.",
    heat_method_3: "Changez un seul radiateur à la fois. Fermez un peu ceux qui sont servis largement, plutôt que d'ouvrir ceux qui manquent.",
    heat_method_4: "Attendez une semaine d'usage normal, puis comparez par un temps semblable.",
    heat_curve_hot: "L'eau semble plus chaude que nécessaire.",
    heat_curve_hot_text: "Peu de vannes sont à fond et les pièces sont assez chaudes. Sens à essayer : baisser la pente.",
    heat_curve_cold: "L'eau ne semble pas assez chaude.",
    heat_curve_cold_text: "Beaucoup de vannes sont à fond et au moins la moitié des radiateurs ont une pièce froide. Vérifiez d'abord que la chaudière tournait, en confort. Ensuite, sens à essayer : monter la pente.",
    heat_curve_imbalance: "Le circuit est déséquilibré : ne touchez pas encore à la pente.",
    heat_curve_imbalance_text: "Des radiateurs manquent de chaleur, ou montent en retard, pendant que d'autres sont presque fermés. Changer la pente ne réglerait pas cela.",
    heat_curve_none: "Pas de signe clair.",
    heat_curve_none_text: "Les vannes n'indiquent ni une eau trop chaude, ni une eau trop froide. Rien ici ne demande de changer la pente.",
    heat_curve_unknown: "On ne peut encore rien dire.",
    heat_curve_unknown_text: "Il manque des données. Il faut au moins trois radiateurs lus avec leur consigne, sur trois jours occupés.",
    heat_curve_figures: "Radiateurs comptés : {n}. Vanne médiane : {median}. Presque fermées : {closed} des relevés ; à fond : {full} ; relevés froids : {cold}.",
    heat_curve_short: "Radiateurs qui manquent de chaleur : {n}. Équilibrez d'abord :",
    heat_curve_late: "Radiateurs qui montent en retard : {n}. Voyez « Équilibrage », et si le chauffage démarre assez tôt.",
    heat_curve_to_balancing: "ouvrir Équilibrage",
    heat_rule_title: "Avant de toucher à la pente",
    heat_rule_order: "Équilibrez d'abord : un seul radiateur mal servi pousse à chauffer l'eau pour tous.",
    heat_rule_direction: "Cet écran donne seulement un sens. Il ne connaît pas à la fois l'eau et le dehors, et ne dit jamais de combien.",
    heat_rule_step: "Un petit cran à la fois, un circuit à la fois, puis une semaine d'attente. Surveillez la remontée du matin.",
    heat_days_title: "Ce que font les vannes, jour par jour",
    heat_nearly_closed: "presque fermées (10 % ou moins)",
    heat_regulating: "en régulation",
    heat_full_open: "à fond (90 % ou plus)",
    heat_col_split: "Part des relevés",
    heat_col_median: "Vanne médiane",
    heat_col_cold: "Relevés froids",
    heat_cold_note: "Relevé froid : plus de 1 °C sous la consigne. Vanne médiane : la moitié des relevés est plus ouverte, l'autre moins.",
    heat_col_outdoor: "Dehors",
    heat_col_water: "Eau",
    heat_degrees_note: "Dehors et eau : moyennes des heures occupées ; l'eau seulement quand le relais chaudière est en marche, si son historique est connu.",
    heat_rule_direction_known: "Cet écran donne seulement un sens, jamais de combien, même avec la température de l'eau et celle du dehors.",
    heat_why_no_outdoor: "La température du dehors n'est pas connue.",
    heat_why_no_water_only: "La température de l'eau n'est pas connue.",
    heat_slope_even: "Jours froids et jours doux : les vannes travaillent pareil",
    heat_slope_even_text: "La pente semble suivre la météo. Si l'eau est trop chaude ou pas assez, elle l'est par tous les temps.",
    heat_slope_flat: "Les vannes s'ouvrent plus les jours froids",
    heat_slope_flat_text: "L'eau ne monte peut-être pas assez quand il fait froid : le sens à étudier serait une pente plus forte, une fois le circuit équilibré.",
    heat_slope_steep: "Les vannes s'ouvrent moins les jours froids",
    heat_slope_steep_text: "L'eau monte peut-être trop quand il fait froid : le sens à étudier serait une pente plus faible, une fois le circuit équilibré.",
    heat_slope_unknown: "Jours froids et jours doux : pas de comparaison",
    heat_slope_why_circuit: "Le circuit lui-même n'a pas pu être lu.",
    heat_slope_why_outdoor: "La sonde du dehors n'a pas de mesure ces jours-là.",
    heat_slope_why_alike: "Il a fait à peu près le même temps tous les jours lus : il faut au moins 5 °C entre les jours froids et les jours doux, et deux jours de chaque.",
    heat_slope_why_limit: "Les vannes sont à fond, ou presque fermées, la plupart du temps des deux côtés : elles ne peuvent pas distinguer ces jours.",
    heat_slope_why_suspect: "La chaudière était sans doute arrêtée ces jours-là.",
    heat_slope_why_against: "Les vannes des jours froids et doux indiquent un sens, la lecture du circuit ci-dessus l'autre : ne touchez pas à la pente et regardez à nouveau avec plus de jours.",
    heat_slope_why_other: "Ces jours ne peuvent pas être comparés.",
    heat_slope_colder: "Jours froids ({n}), {outdoor} dehors.",
    heat_slope_milder: "Jours doux ({n}), {outdoor} dehors.",
    heat_slope_water: "Eau à {water}.",
    heat_slope_valves: "Vanne médiane {median}, à fond {full}, relevés froids {cold}.",
    heat_slope_few: "Moins de trois jours d'un côté : à confirmer. Le soleil, le vent et les occupants comptent aussi.",
    heat_probe_title: "Sondes de l'eau et du dehors",
    heat_probe_help: "Deux sondes de température de Home Assistant, seulement lues. Celle du dehors sert à tous les circuits ; celle de l'eau est celle du départ de ce circuit. Rien n'est réglé dans le chauffage.",
    heat_probe_outdoor: "Température du dehors",
    heat_probe_water: "Température de l'eau de ce circuit",
    heat_probe_none: "aucune",
    heat_probe_gone: "sonde supprimée depuis",
    heat_probe_by_hand: "La sonde de l'eau va avec un relais chaudière : des pièces choisies à la main n'en ont pas.",
    heat_probe_admin: "Seul un administrateur peut les choisir.",
    heat_probe_err_file: "Le fichier des sondes de l'eau et du dehors est illisible, ou vient d'une version plus récente de l'intégration. Il est laissé tel quel ; le journal de Home Assistant dit pourquoi.",
    heat_probe_err_gone: "Cette sonde n'existe plus. Choisissez-en une autre.",
    heat_probe_err_kind: "Home Assistant ne garde pas d'historique de température pour cette sonde. Choisissez-en une autre.",
    heat_excluded_n: "Radiateurs non comptés : {n} sur {total}",
    heat_level_none: "Confiance : aucune. Ce qu'il manque",
    heat_level_low: "Confiance : faible. Pourquoi",
    heat_level_medium: "Confiance : moyenne. Pourquoi",
    heat_why_few_days: "Moins de 5 jours lus : un jour doux ou inhabituel pèse beaucoup.",
    heat_why_gaps: "Des mesures manquent : moins de 80 % de celles attendues.",
    heat_why_setpoint_not_read: "La consigne n'a pas été enregistrée : rien ne dit si la pièce est assez chaude.",
    heat_why_suspect_temperature: "30 °C ou plus ont été lus : la tête est peut-être couverte ou mal placée.",
    heat_why_near_radiator: "La température est lue près du radiateur : la pièce est peut-être plus fraîche qu'il n'y paraît.",
    heat_why_many_excluded: "Beaucoup de radiateurs n'ont pas pu être comptés.",
    heat_why_hourly: "Lu sur des moyennes par heure : les courts moments à fond ne se voient pas, et le manque de chaleur est sous-estimé.",
    heat_why_suspect_days: "Un jour suspect est compté : la chaudière était sans doute arrêtée.",
    heat_why_no_sensor: "Pas de sonde de pièce utilisée : la température est celle de la tête.",
    heat_why_no_water: "La température de l'eau et celle du dehors ne sont pas connues.",
    heat_why_not_verified: "Pas de vérification sur place : sans elle, la confiance n'est jamais élevée.",
    heat_why_occupancy: "Les jours ou les heures d'occupation ne sont pas connus.",
    heat_why_no_valve: "L'ouverture de la vanne n'a pas été enregistrée.",
    heat_why_no_temperature: "La température n'a pas été enregistrée.",
    heat_why_not_enough: "Trop peu de mesures : il faut au moins 3 jours occupés et 12 heures.",
    heat_why_too_few_heads: "Moins de 3 radiateurs ont pu être comptés.",
    heat_why_other: "Autre raison ({code}).",
    tab_journal: "Journal",
    jrn_title: "Journal des réglages",
    jrn_lead: "Notez ici ce que vous réglez à la main : le té d'un radiateur, ou la loi d'eau d'un circuit. Un seul réglage à la fois par circuit, puis une semaine d'usage normal : l'écran compare alors les jours d'avant et ceux d'après. Rien n'est envoyé aux têtes, aux relais ni à la chaudière.",
    jrn_admin: "Seul un administrateur de Home Assistant peut noter, corriger ou supprimer un réglage.",
    jrn_new: "Noter un réglage",
    jrn_note_one: "Noter un réglage",
    jrn_note_curve: "Noter un changement de loi d'eau",
    jrn_empty: "Aucun réglage noté pour l'instant.",
    jrn_error: "Le journal n'a pas pu être lu.",
    jrn_write_error: "Ce n'est pas enregistré.",
    jrn_err_file: "Le fichier du journal est illisible, ou vient d'une version plus récente de l'intégration. Il est laissé tel quel ; le journal de Home Assistant dit pourquoi.",
    jrn_err_disk: "Home Assistant n'a pas pu écrire sur son disque : il est peut-être plein ou en panne.",
    jrn_err_gone: "Ce réglage n'est plus dans le journal. Actualisez la page.",
    jrn_curve_of: "Loi d'eau, {circuit}",
    jrn_by_hand: "pièces choisies à la main",
    jrn_circuit_of: "Circuit : {circuit}",
    jrn_not_noted: "non noté",
    jrn_compare: "Comparer avant / après",
    jrn_close: "Fermer la comparaison",
    jrn_edit: "Corriger",
    jrn_delete: "Supprimer",
    jrn_confirm_delete: "Supprimer du journal « {what} », {when} ? La note et le résumé des jours d'avant seront perdus.",
    jrn_form_new: "Nouveau réglage",
    jrn_form_edit: "Corriger un réglage",
    jrn_form_help: "Notez-le le jour même, et comparez dans les deux semaines : au-delà, il ne reste que des moyennes par heure, moins précises.",
    jrn_what: "Ce que vous avez réglé",
    jrn_kind_radiator: "Un radiateur (té de réglage)",
    jrn_kind_curve: "La loi d'eau du circuit (pente)",
    jrn_pick: "Choisir…",
    jrn_when: "Date et heure du réglage",
    jrn_value_before: "Valeur avant",
    jrn_value_after: "Valeur après",
    jrn_example_turns: "par exemple : 3 tours",
    jrn_example_slope: "par exemple : 20",
    jrn_note: "Note (facultatif)",
    jrn_save: "Enregistrer",
    jrn_cancel: "Annuler",
    jrn_no_circuit: "Aucun relais de chaudière connu. Choisissez d'abord, dans l'onglet « Équilibrage », les pièces qui reçoivent la même eau, puis revenez ici.",
    jrn_problem_circuit: "Choisissez le circuit.",
    jrn_problem_radiator: "Choisissez le radiateur.",
    jrn_problem_date: "Donnez une date et une heure passées, à partir de l'an 2000.",
    jrn_problem_value: "Donnez la nouvelle valeur.",
    jrn_compare_error: "La comparaison n'a pas pu se faire.",
    jrn_same: "Même lecture avant et après : {reading}",
    jrn_changed: "La lecture a changé. Avant : {before}. Après : {after}.",
    jrn_witness: "Regardez aussi le reste du circuit, plus bas : s'il a bougé autant, c'est sans doute la météo et non votre réglage.",
    jrn_no_witness: "Un temps plus doux ferme les vannes, un temps plus froid les ouvre : exactement comme un changement de pente. Comparez vous-même la météo des deux périodes.",
    jrn_mixed: "On ne peut pas dire quel réglage a eu quel effet.",
    jrn_mixed_text: "Un autre réglage du même circuit tombe dans les jours comparés, ou le même jour :",
    jrn_early: "Trop tôt pour comparer.",
    jrn_unknown: "On ne sait pas : la comparaison n'est pas possible.",
    jrn_weather: "La météo n'est pas corrigée.",
    jrn_weather_text: "La météo n'est pas corrigée ici. Cet écran montre ce qui a changé, pas pourquoi.",
    jrn_before: "Avant",
    jrn_after: "Après",
    jrn_difference: "Écart",
    jrn_side: "{n} jours occupés, du {from} au {to}, de {start} h à {end} h.",
    jrn_side_one: "1 jour occupé, {from}, de {start} h à {end} h.",
    jrn_side_none: "aucun jour occupé trouvé.",
    jrn_side_empty: "aucun jour complet depuis le réglage.",
    jrn_left_out: "Écarté, chaudière sans doute arrêtée : {days}.",
    jrn_by_user: "Écarté à la main : {days}.",
    jrn_suspect: "Compté, mais la chaudière était peut-être arrêtée : {days}.",
    jrn_day_itself: "Le jour du réglage n'est compté d'aucun côté.",
    jrn_cut: "La période a été raccourcie pour laisser dehors un autre réglage du circuit.",
    jrn_more: "Des jours peuvent encore s'ajouter jusqu'au {day}.",
    jrn_hourly: "Lu sur des moyennes par heure des deux côtés, car le détail n'est gardé que {n} jours environ : c'est moins précis.",
    jrn_table_head: "Ce radiateur",
    jrn_table_witness: "Tout le circuit, sur les mêmes jours",
    jrn_table_circuit: "Le circuit",
    jrn_row_temperature: "Température",
    jrn_row_setpoint: "Consigne",
    jrn_row_valve: "Vanne, en moyenne",
    jrn_row_full: "Temps à fond",
    jrn_row_short: "Temps à fond et trop froid",
    jrn_row_rise: "Montée du matin (°C/h)",
    jrn_row_median: "Vanne médiane",
    jrn_row_closed: "Relevés presque fermés",
    jrn_row_circuit_full: "Relevés à fond",
    jrn_row_cold: "Relevés froids",
    jrn_row_short_heads: "Radiateurs en manque de chaleur ou en retard",
    jrn_row_judged: "Radiateurs comptés",
    jrn_points: "pts",
    jrn_days: "Écarter des jours",
    jrn_days_help: "Décochez les congés et les jours inhabituels. Le choix est gardé avec ce réglage.",
    jrn_why_weather: "La météo n'est pas corrigée.",
    jrn_why_setpoint: "La consigne n'est pas la même avant et après.",
    jrn_why_sensor: "La température n'est pas lue au même endroit avant et après (tête ou sonde de pièce).",
    jrn_why_heads: "Les radiateurs comptés ne sont pas les mêmes avant et après.",
    jrn_why_other: "Un autre réglage du même circuit tombe dans les jours comparés.",
    jrn_why_left_out: "Des jours où toutes les vannes étaient ouvertes et les pièces froides ont été écartés après le réglage : chaudière arrêtée, ou plus assez de chaleur depuis le réglage.",
    jrn_why_early: "Il faut au moins 3 jours occupés après le réglage ; 5 valent mieux.",
    jrn_why_before: "Les jours d'avant ne suffisent pas.",
    jrn_why_after: "Les jours d'après ne suffisent pas.",
    jrn_err_comparison: "La comparaison et le réglage ne vont pas ensemble. Revenez à la comparaison et recommencez.",
    jrn_cmp_from: "D'après la comparaison : {what}",
    jrn_cmp_linked: "Lié à la comparaison « {what} » : elle sera refaite avant et après.",
    jrn_cmp_not_linked: "Ce radiateur, ou ce circuit, n'est pas celui de la comparaison « {what} » : ils ne seront pas liés.",
    jrn_cmp_title: "La comparaison d'origine : {what}",
    jrn_cmp_same: "Même constat avant et après : {reading}.",
    jrn_cmp_changed: "Le constat a changé. Avant : {before}. Après : {after}.",
    jrn_cmp_before_only: "Avant : {before}.",
    jrn_cmp_uneven: "l'un manque de chaleur, l'autre a de la marge",
    jrn_cmp_no_spare: "l'un manque de chaleur, l'autre est mieux servi mais n'a pas de marge",
    jrn_cmp_short_alike: "il manque de la chaleur, sans écart net entre eux",
    jrn_cmp_harmless: "l'un est mieux servi, l'autre ne manque pas nettement de chaleur",
    jrn_cmp_even: "pas d'écart net",
    jrn_cmp_all_open: "toutes les vannes sont grandes ouvertes",
    jrn_cmp_not_confirmed: "pas encore sûr, les deux périodes ne disent pas la même chose",
    jrn_cmp_setpoints: "consignes à plus de 0,5 °C d'écart, ils ne se comparent pas",
    jrn_cmp_unknown: "on ne sait pas",
    jrn_cmp_who: "{reading} (le mieux servi : {a} ; l'autre : {b})",
    jrn_cmp_early: "Il faut au moins 4 jours occupés après le réglage pour cette comparaison, 2 dans chaque période.",
    jrn_cmp_valve: "Vanne, en moyenne",
    jrn_cmp_gap: "Par rapport à la consigne",
    jrn_cmp_own: "Température lue par la tête",
    jrn_cmp_between: "Entre les deux",
    jrn_cmp_note: "Les radiateurs sont ceux du jour de la saisie, les mêmes des deux côtés.",
    jrn_cmp_sign: "« Entre les deux » : {a} moins {b}.",
    jrn_cmp_left_out: "Non lu d'un côté, donc laissé hors des deux : {names}.",
    jrn_why_heads_left_out: "Des radiateurs de cette comparaison n'ont pas pu être lus d'un côté.",
    jrn_why_volumes: "Ces radiateurs ne sont plus regroupés de la même façon. Les chiffres suivent toujours le regroupement du jour de la saisie.",
    jrn_why_volumes_file: "Les lieux que vous avez définis sont illisibles : rien ne dit si le regroupement a changé depuis.",
    panel_title: "Danfoss Ally — Bâtiment",
    panel_menu: "Menu",
    panel_read_at: "État lu dans Home Assistant : {when}",
    panel_read_failed: "La dernière lecture a échoué ou est revenue vide : cet état plus ancien reste affiché.",
    overview_unavailable: "Vue d'ensemble indisponible (l'intégration ne l'expose peut-être pas encore).",
    troubles_title: "À vérifier : {n}",
    troubles_more: "{n} de plus",
    trouble_relay: "relais de chaudière hors ligne",
    trouble_relay_effect: "La demande de chauffe peut ne pas atteindre la chaudière.",
    trouble_head: "tête hors ligne",
    trouble_since: "depuis le {date}",
    trouble_since_least: "depuis au moins le {date}",
    trouble_gateway: "passerelle hors ligne",
    trouble_sensor: "sonde de pièce hors ligne",
    trouble_heads_faults: "têtes en défaut : {n}",
    room_sensor_offline: "Sonde hors ligne",
    fleet_rooms: "Pièces",
    fleet_rooms_one: "Pièce",
    fleet_heads: "Têtes",
    fleet_heads_one: "Tête",
    fleet_gateways: "Passerelles",
    fleet_gateways_one: "Passerelle",
    fleet_offline: "Hors ligne",
    fleet_low_battery: "Batterie faible",
    fleet_heating: "En demande de chauffe",
    valve_exercise: "Exercice de vanne",
    fleet_faults: "Défauts",
    fleet_faults_one: "Défaut",
    fleet_relays_on: "Relais actifs",
    fleet_relays_on_one: "Relais actif",
    holiday_active: "Vacances",
    holiday_some: "Vacances {n}",
    holiday_until: "jusqu'au {date}",
    gateway_online: "{n} en ligne",
    rooms_linked: "{n} pièces liées",
    rooms_linked_one: "{n} pièce liée",
    relay_offline: "Hors ligne",
    relay_on: "Marche",
    relay_off: "Arrêt",
    room_offline_n: "{n} hors ligne",
    room_low_battery_n: "{n} batteries faibles",
    room_low_battery_n_one: "{n} batterie faible",
    room_faults_n: "{n} défauts",
    room_faults_n_one: "{n} défaut",
    room_calling: "Demande de chauffe",
    room_window: "Fenêtre ouverte",
    room_window_blind_n: "Fenêtre ouverte non détectée par {n} tête(s) sur {total}",
    room_ok: "OK",
    room_single_head: "Tête seule, sans groupe",
    room_named_after_head: "Pièce de l'app non retrouvée : nom de la tête",
    room_app_name: "Autre nom dans l'app : {name}",
    // --- Carte par zone, autres zones du panneau (§8.3) ---
    pick_area: "Zone (tout thermostat)",
    allow_foreign_writes: "Autoriser le réglage de la consigne des thermostats d'autres intégrations",
    allow_foreign_writes_hint: "Désactivé par défaut : ces thermostats sont alors en lecture seule. Réservé aux administrateurs, et jamais pour une tête Danfoss Ally vue par une autre intégration.",
    pick_hint: "Choisissez une pièce Danfoss Ally, ou une zone Home Assistant pour en montrer tous les thermostats.",
    areas_unavailable: "Aucune zone ne contient de thermostat.",
    unknown_area: "Zone inconnue ({id})",
    area_ally_room: "Pièce Danfoss Ally : {name}",
    area_climates: "Thermostats",
    area_other_climates: "Autres thermostats de la zone",
    area_no_climate: "Aucun thermostat dans cette zone.",
    area_ally_climate: "Danfoss Ally : se règle depuis sa carte pièce",
    climate_write_failed: "{name} : la consigne n'a pas pu être envoyée",
    head_heat_required: "Demande de chauffe",
    head_linkquality: "Qualité du lien {value}",
    humidity: "{value} %",
    area_room_sensor: "Capteur de pièce",
    area_room_sensors: "Moyenne de {n} capteurs de pièce",
    area_room_sensors_range: "Moyenne de {n} capteurs de pièce ({min}–{max} °C)",
    head_external_sensor: "Régule sur un capteur de pièce externe ({value})",
    head_external_note: "Capteur de pièce externe · mesure propre de la tête {head}",
    action_heating: "Chauffe",
    action_preheating: "Préchauffe",
    action_idle: "Au repos",
    action_off: "Arrêt",
    panel_other_areas: "Autres thermostats par zone",
    panel_other_areas_hint: "Entités climate des autres intégrations, regroupées par zone Home Assistant. Lecture seule.",
    panel_show_other_areas: "Autres zones",
    panel_no_other_areas: "Aucune zone ne contient de thermostat d'une autre intégration.",
    nav_breadcrumb: "Fil d'Ariane",
    nav_building: "Bâtiment",
    nav_heads_n: "{n} têtes",
    nav_heads_n_one: "{n} tête",
    nav_room_not_found: "Cette pièce n'est plus dans la vue d'ensemble.",
    nav_single_head_note: "Cette pièce n'a qu'une tête et pas de groupe-programme : elle n'a aucun réglage de pièce. Ses réglages sont ceux de la tête.",
    nav_element_not_found: "Cet élément n'est plus dans la vue d'ensemble.",
    el_elements: "Têtes et sondes",
    el_gateways: "Passerelles",
    el_kind_head: "Tête thermostatique",
    el_kind_sensor: "Capteur de pièce",
    el_temperature: "{value} °C",
    el_humidity: "Humidité {value} %",
    el_kind_relay: "Relais de chaudière",
    el_relay_rooms: "Pièces qui pilotent ce relais",
    relay_rooms_all: "Pièces de ce relais",
    relay_room_linked: "Liée",
    relay_room_unlinked: "Non liée",
    relay_room_link: "Lier",
    relay_room_unlink: "Délier",
    relay_room_pending: "En attente du pont…",
    relay_room_last: "Dernière pièce liée : à délier dans l'app Danfoss",
    relay_rooms_read_only: "Lecture seule : le pont n'accepte pas de modification des pièces de ce relais (option relay_links_writes du module), ou vous n'êtes pas administrateur.",
    relay_rooms_warning: "Attention : lier ou délier une pièce change la demande de chauffe de la chaudière. Une pièce liée qui demande de la chaleur fait démarrer la chaudière.",
    relay_rooms_confirm_link: "Lier « {room} » à « {relay} » ? Quand cette pièce demandera de la chaleur, la chaudière démarrera.",
    relay_rooms_confirm_unlink: "Délier « {room} » de « {relay} » ? Cette pièce ne fera plus démarrer la chaudière.",
    relay_rooms_error: "Non envoyé : {message}",
    sensor_room_title: "Pièce Danfoss",
    sensor_room_none: "Dans aucune pièce",
    sensor_room_read_only: "Lecture seule : le pont n'accepte pas de changement de pièce pour ce capteur (option sensor_rooms_writes du module), ou vous n'êtes pas administrateur.",
    sensor_room_warning: "Attention : dans Danfoss Ally, un capteur placé dans une pièce devient la mesure de référence de la pièce : ses têtes peuvent alors réguler dessus.",
    sensor_room_choose: "Choisir une pièce…",
    sensor_room_assign: "Placer dans cette pièce",
    sensor_room_move: "Déplacer dans cette pièce",
    sensor_room_remove: "Retirer de cette pièce",
    sensor_room_no_choice: "Toutes les pièces de cette maison ont déjà un capteur.",
    sensor_room_confirm_assign: "Placer « {sensor} » dans « {room} » ? Les têtes de « {room} » pourront alors réguler sur ce capteur.",
    sensor_room_confirm_remove: "Retirer « {sensor} » de « {room} » ? Les têtes de « {room} » ne l'utiliseront plus comme référence.",
    sensor_room_confirm_move: "Déplacer « {sensor} » de « {from} » vers « {room} » ? Il est d'abord retiré de « {from} » (ses têtes ne l'utilisent plus), puis placé dans « {room} » (ses têtes pourront alors réguler dessus). Si la seconde étape échoue, le capteur reste dans aucune pièce.",
    sensor_room_timeout: "Le pont n'a pas encore confirmé la modification. La page montre sa dernière lecture ; actualisez plus tard.",
    relay_rooms_timeout: "Le pont n'a pas encore confirmé la modification. La liste montre sa dernière lecture ; actualisez plus tard.",
    el_kind_gateway: "Passerelle",
    el_state: "État",
    el_room_entities: "Entités de la pièce",
    el_group_controls: "Commandes et mesures",
    el_group_config: "Réglages",
    el_group_diagnostic: "Diagnostic",
    el_entities_hint: "Sélectionnez une ligne pour l'ouvrir dans Home Assistant. Un réglage s'y modifie, par sa propre entité ; un réglage indisponible ne peut pas être modifié.",
    el_no_device: "Aucun appareil Home Assistant ne correspond à cet élément : rien à configurer ici.",
    el_no_entities: "Cet appareil n'a aucune entité visible.",
    el_unavailable: "Indisponible",
    el_window_closed: "Fenêtre fermée",
    el_heat_request: "Demande de chauffe",
    el_no_heat_request: "Pas de demande de chauffe",
    el_carries: "Porte {heads} et {relays}",
    el_relays_n: "{n} relais",
    area_heating_n: "{n} en chauffe"
  }
};
function lang(hass) {
  const code = (hass?.language ?? "en").toLowerCase();
  return code.startsWith("fr") ? "fr" : "en";
}
function t$1(hass, key, vars = {}) {
  const dict = STRINGS[lang(hass)];
  let text = dict[pluralKey(dict, lang(hass), key, vars.n)] ?? STRINGS.en[key] ?? String(key);
  for (const [name, value] of Object.entries(vars)) {
    text = text.split(`{${name}}`).join(typeof value === "number" ? numberText(hass, value, 2) : value);
  }
  return text;
}
function pluralKey(dict, code, key, n3) {
  const one = `${key}_one`;
  return typeof n3 === "number" && one in dict && new Intl.PluralRules(code).select(n3) === "one" ? one : key;
}
function numberText(hass, value, digits = 1) {
  if (value === null) {
    return "–";
  }
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor || 0;
  return rounded.toLocaleString(lang(hass), { maximumFractionDigits: digits, useGrouping: false });
}
const DAY_LABEL_KEYS = {
  mon: "day_mon",
  tue: "day_tue",
  wed: "day_wed",
  thu: "day_thu",
  fri: "day_fri",
  sat: "day_sat",
  sun: "day_sun"
};
function dayLabel(hass, day) {
  return t$1(hass, DAY_LABEL_KEYS[day]);
}
function language(hass) {
  return lang(hass);
}
const MODE_KEYS = {
  at_home: "mode_at_home",
  leaving_home: "mode_leaving_home",
  manual: "mode_manual",
  pause: "mode_pause",
  holiday: "mode_holiday",
  holiday_sat: "mode_holiday",
  // Pièce d'un coordinateur : suit son programme.
  schedule: "mode_schedule",
  auto: "mode_schedule"
};
function modeLabel(hass, mode) {
  const key = mode ? MODE_KEYS[mode] : void 0;
  return key ? t$1(hass, key) : mode ?? "—";
}
const ACTION_KEYS = {
  heating: "action_heating",
  preheating: "action_preheating",
  idle: "action_idle",
  off: "action_off"
};
function actionLabel(hass, action) {
  const key = ACTION_KEYS[action];
  return key ? t$1(hass, key) : action;
}
const ERROR_KEYS = /* @__PURE__ */ new Set([
  "err_invalid_time",
  "err_empty_or_reversed",
  "err_overlap",
  "err_too_many_transitions",
  "err_unknown_target",
  "err_grouped_device",
  "err_not_admin",
  "err_cloud_refused",
  "err_session_expired",
  "err_unknown"
]);
function errorText(hass, code, vars = {}) {
  const key = `err_${code}`;
  return t$1(hass, ERROR_KEYS.has(key) ? key : "err_unknown", vars);
}
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const MINUTES_PER_DAY = 24 * 60;
function parseHHMM(value) {
  const m2 = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m2) {
    return null;
  }
  const hours = Number(m2[1]);
  const minutes = Number(m2[2]);
  if (hours > 23 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}
function indexedDayBars(ranges) {
  const bars = [];
  ranges.forEach((range, index) => {
    const start = parseHHMM(range.start);
    const end = parseHHMM(range.end);
    if (start === null || end === null || end <= start) {
      return;
    }
    bars.push({
      index,
      start: range.start,
      end: range.end,
      leftPct: start / MINUTES_PER_DAY * 100,
      widthPct: (end - start) / MINUTES_PER_DAY * 100
    });
  });
  bars.sort((a2, b2) => a2.leftPct - b2.leftPct);
  return bars;
}
function dayBars(ranges) {
  return indexedDayBars(ranges).map(({ start, end, leftPct, widthPct }) => ({
    start,
    end,
    leftPct,
    widthPct
  }));
}
function isSetbackOnly(ranges) {
  return dayBars(ranges).length === 0;
}
function formatReadAt(iso, lang2) {
  if (!iso) {
    return null;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return new Intl.DateTimeFormat(lang2, {
    dateStyle: "short",
    timeStyle: "short"
  }).format(date);
}
function formatDayTime(iso, lang2) {
  const date = new Date(iso ?? Number.NaN);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return new Intl.DateTimeFormat(lang2, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}
const CARD_VERSION = "2027.1.0";
function needsReload(cardVersion, serverVersion) {
  if (!serverVersion) {
    return false;
  }
  return cardVersion !== serverVersion;
}
function renderSetpoints(hass, comfort, setback) {
  const fmt = (v2) => v2 === null ? "—" : t$1(hass, "degree", { value: v2 });
  return b`
    <div class="setpoints">
      <span class="chip comfort">
        <span class="swatch comfort"></span>${t$1(hass, "comfort")} ${fmt(comfort)}
      </span>
      <span class="chip setback">
        <span class="swatch setback"></span>${t$1(hass, "setback")} ${fmt(setback)}
      </span>
    </div>
  `;
}
function renderScale() {
  return b`
    <div class="scale" aria-hidden="true">
      <span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span>
    </div>
  `;
}
function dayAriaLabel(hass, day, bars, setbackOnly) {
  const name = dayLabel(hass, day);
  if (setbackOnly) {
    return `${name} — ${t$1(hass, "setback_all_day")}`;
  }
  const parts = bars.map((bar) => t$1(hass, "range_label", { start: bar.start, end: bar.end }));
  return `${name} — ${parts.join(", ")}`;
}
function renderReadDay(hass, day, ranges) {
  const bars = dayBars(ranges);
  const label = dayAriaLabel(hass, day, bars, isSetbackOnly(ranges));
  return b`
    <div class="day">
      <span class="day-label">${dayLabel(hass, day)}</span>
      <div class="track" role="img" aria-label=${label}>
        ${bars.map(
    (bar) => b`
            <div
              class="bar"
              style="left:${bar.leftPct}%;width:${bar.widthPct}%"
              title=${t$1(hass, "range_label", { start: bar.start, end: bar.end })}
            ></div>
          `
  )}
      </div>
    </div>
  `;
}
function renderReadGrid(hass, schedule) {
  return b`
    <div class="grid">
      ${renderScale()}
      ${DAY_KEYS.map((day) => renderReadDay(hass, day, schedule.days[day] ?? []))}
    </div>
  `;
}
function renderBadge(kind, icon, label) {
  return b`
    <span class="badge ${kind}" title=${label} role="img" aria-label=${label}>${icon}</span>
  `;
}
function jobStatusKind(status) {
  switch (status) {
    case "applied":
      return "ok";
    case "partial":
      return "warn";
    case "failed":
      return "off";
    default:
      return "muted";
  }
}
function renderJobBanner(hass, job) {
  if (!job) {
    return A;
  }
  const key = `job_status_${job.status}`;
  return b`
    <div class="job">
      <span class="job-title">${t$1(hass, "job_heading")}</span>
      <span class="pill ${jobStatusKind(job.status)}">${t$1(hass, key)}</span>
    </div>
  `;
}
function renderCardFooter(hass, schedule, canRefresh, refreshing, onRefresh) {
  const when = formatReadAt(schedule?.read_at, language(hass));
  const lastRead = when ? t$1(hass, "last_read", { when }) : t$1(hass, "never_read");
  return b`
    <div class="footer">
      <button
        class="refresh"
        @click=${onRefresh}
        ?disabled=${!canRefresh || refreshing}
        aria-label=${t$1(hass, "refresh")}
      >
        ${ICON_REFRESH}<span>${t$1(hass, "refresh")}</span>
      </button>
      <span class="read-at">${lastRead}</span>
      <span class="version">${t$1(hass, "version", { version: CARD_VERSION })}</span>
    </div>
  `;
}
function renderReloadBanner(hass, onReload) {
  return b`
    <div class="reload">
      <span>${t$1(hass, "reload_available")}</span>
      <button @click=${onReload}>${t$1(hass, "reload")}</button>
    </div>
  `;
}
const cardSharedStyles = i$4`
  :host {
    display: block;
  }
  .content {
    padding: 0 16px 16px;
  }
  .titlebar {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding-top: 16px;
  }
  .room {
    font-size: 1.4rem;
    font-weight: 500;
    color: var(--primary-text-color);
  }
  .actions {
    display: inline-flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .hint {
    margin-top: 8px;
    color: var(--secondary-text-color);
    font-size: 0.9rem;
  }
  .banner {
    margin-top: 10px;
    padding: 8px 12px;
    border: 1px solid transparent;
    border-radius: 8px;
    font-size: max(12px, 0.85rem);
    color: var(--primary-text-color);
  }
  .banner.error {
    border-color: var(--error-color, #db4437);
    background: color-mix(in srgb, var(--error-color, #db4437) 22%, var(--card-background-color, #fff));
  }
  .btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    border: 1px solid var(--divider-color, #e0e0e0);
    border-radius: 16px;
    padding: 6px 12px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    font: inherit;
    font-size: max(12px, 0.85rem);
  }
  .btn svg {
    width: 16px;
    height: 16px;
    fill: currentColor;
  }
  .btn:hover:not(:disabled) {
    background: var(--secondary-background-color, #f0f0f0);
  }
  .btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .btn.primary {
    background: var(--primary-text-color);
    color: var(--card-background-color, #fff);
    border-color: transparent;
  }
  .btn.primary:hover:not(:disabled) {
    background: var(--primary-text-color);
    opacity: 0.85;
  }
  .btn.ghost {
    background: transparent;
  }
  .btn.tiny {
    padding: 4px 10px;
    font-size: max(12px, 0.8rem);
  }
  .btn.icon {
    padding: 4px;
    border-radius: 8px;
  }
  .setpoints {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 8px 0;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 14px;
    font-size: 0.9rem;
    background: var(--secondary-background-color, #f0f0f0);
    color: var(--primary-text-color);
  }
  .swatch {
    width: 12px;
    height: 12px;
    border-radius: 3px;
  }
  .swatch.comfort,
  .bar {
    background: var(--danfoss-comfort-color, var(--primary-color, #03a9f4));
  }
  .swatch.setback {
    background: var(--danfoss-setback-color, var(--disabled-text-color, #9e9e9e));
  }
  .grid {
    margin: 8px 0 4px;
  }
  .scale {
    display: flex;
    justify-content: space-between;
    margin: 0 0 4px calc(2.6rem + 8px);
    color: var(--secondary-text-color);
    font-size: max(12px, 0.7rem);
  }
  .day {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 3px 0;
  }
  .day-label {
    flex: 0 0 2.6rem;
    font-size: max(12px, 0.8rem);
    color: var(--secondary-text-color);
  }
  .track {
    position: relative;
    flex: 1 1 auto;
    height: 16px;
    border-radius: 4px;
    background: var(--danfoss-track-color, var(--divider-color, #e0e0e0));
    background-image: linear-gradient(
      to right,
      transparent 0,
      transparent calc(100% - 1px),
      rgba(127, 127, 127, 0.35) calc(100% - 1px),
      rgba(127, 127, 127, 0.35) 100%
    );
    background-size: 25% 100%;
    overflow: hidden;
  }
  .bar {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: 3px;
    min-width: 2px;
  }
  .heads {
    margin-top: 14px;
  }
  .heads-title {
    font-size: max(12px, 0.85rem);
    font-weight: 500;
    color: var(--secondary-text-color);
    margin-bottom: 6px;
  }
  .heads-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .head-name {
    font-size: 0.9rem;
    color: var(--primary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .badges {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: 0 0 auto;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .badge {
    display: inline-flex;
    width: 20px;
    height: 20px;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
  }
  .badge svg {
    width: 15px;
    height: 15px;
    fill: currentColor;
  }
  .badge.ok {
    color: var(--success-color, #43a047);
  }
  /* Un cercle, en plus de la couleur : une pile faible ne se lit pas qu'à sa teinte. */
  .badge.warn {
    box-sizing: border-box;
    border: 1px solid transparent;
    border-color: var(--warning-color, #ffa600);
    background: color-mix(in srgb, var(--warning-color, #ffa600) 22%, var(--card-background-color, #fff));
    color: var(--primary-text-color);
  }
  .badge.off,
  .badge.muted {
    color: var(--secondary-text-color, #5e5e5e);
  }
  .pill {
    border: 1px solid transparent;
    font-size: max(12px, 0.7rem);
    padding: 2px 8px;
    border-radius: 10px;
    background: var(--secondary-background-color, #eee);
    color: var(--primary-text-color);
    white-space: nowrap;
  }
  .pill.ok {
    border-color: var(--success-color, #43a047);
    background: color-mix(in srgb, var(--success-color, #43a047) 22%, var(--card-background-color, #fff));
  }
  .pill.warn {
    border-color: var(--warning-color, #ffa600);
    background: color-mix(in srgb, var(--warning-color, #ffa600) 22%, var(--card-background-color, #fff));
  }
  .pill.off {
    border-color: var(--error-color, #db4437);
    background: color-mix(in srgb, var(--error-color, #db4437) 22%, var(--card-background-color, #fff));
  }
  .job {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 12px;
  }
  .job-title {
    font-size: max(12px, 0.8rem);
    color: var(--secondary-text-color);
  }
  .footer {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 12px;
    margin-top: 16px;
  }
  .refresh {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    border: 1px solid var(--divider-color, #e0e0e0);
    border-radius: 16px;
    padding: 5px 12px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    font: inherit;
    font-size: max(12px, 0.85rem);
  }
  .refresh:hover:not(:disabled) {
    background: var(--secondary-background-color, #f0f0f0);
  }
  .refresh:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .refresh svg {
    width: 16px;
    height: 16px;
    fill: currentColor;
  }
  .read-at {
    color: var(--secondary-text-color);
    font-size: max(12px, 0.8rem);
  }
  .version {
    margin-left: auto;
    color: var(--secondary-text-color);
    font-size: max(12px, 0.75rem);
  }
  .reload {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 12px;
    padding: 8px 12px;
    border: 1px solid transparent;
    border-radius: 8px;
    border-color: var(--warning-color, #ffa600);
    background: color-mix(in srgb, var(--warning-color, #ffa600) 22%, var(--card-background-color, #fff));
    color: var(--primary-text-color);
  }
  .reload button {
    cursor: pointer;
    border: none;
    border-radius: 6px;
    padding: 4px 12px;
    background: var(--primary-text-color);
    color: var(--card-background-color, #fff);
    font: inherit;
  }
  @media (max-width: 600px), (pointer: coarse) {
    .btn,
    .refresh,
    .reload button {
      box-sizing: border-box;
      min-width: 44px;
      min-height: 44px;
    }
    .btn,
    .refresh {
      justify-content: center;
      border-radius: 22px;
    }
    /* 'min-width' remplace la largeur du texte : ne pas rétrécir en dessous. */
    .btn,
    .refresh,
    .reload button {
      flex-shrink: 0;
    }
  }
`;
const ICON_CHECK = w`<svg viewBox="0 0 24 24"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.42z" /></svg>`;
const ICON_MINUS = w`<svg viewBox="0 0 24 24"><path d="M19 13H5v-2h14z" /></svg>`;
const ICON_PLUS = w`<svg viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z" /></svg>`;
const ICON_ALERT = w`<svg viewBox="0 0 24 24"><path d="M13 14h-2V9h2m0 9h-2v-2h2M1 21h22L12 2z" /></svg>`;
const ICON_WRENCH = w`<svg viewBox="0 0 24 24"><path d="M22.7 19 13.6 9.9c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z" /></svg>`;
const ICON_WIFI = w`<svg viewBox="0 0 24 24"><path d="M12 21 2 9c5.5-5 14.5-5 20 0zm0-3.5 3.5-4.2a5.3 5.3 0 0 0-7 0z" /></svg>`;
const ICON_WIFI_OFF = w`<svg viewBox="0 0 24 24"><path d="M2.3 4.3 1 5.6l2.3 2.3C2.8 8.3 2.4 8.6 2 9l10 12 3.3-4L18 19.7l1.3-1.4zM12 21ZM20.6 8.3A14 14 0 0 0 9.9 5.8l9.1 9.1 2.9-3.6c-.4-.3-.8-.7-1.3-1z" /></svg>`;
const ICON_REFRESH = w`<svg viewBox="0 0 24 24"><path d="M17.65 6.35A8 8 0 1 0 19.73 14h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z" /></svg>`;
const ICON_EDIT = w`<svg viewBox="0 0 24 24"><path d="M20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75M3 17.25V21h3.75L17.81 9.93l-3.75-3.75z" /></svg>`;
const ICON_SAVE = w`<svg viewBox="0 0 24 24"><path d="M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7zm-5 16a3 3 0 1 1 0-6 3 3 0 0 1 0 6m3-10H5V5h10z" /></svg>`;
const ICON_TRASH = w`<svg viewBox="0 0 24 24"><path d="M19 4h-3.5l-1-1h-5l-1 1H5v2h14zM6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6z" /></svg>`;
const ICON_COPY = w`<svg viewBox="0 0 24 24"><path d="M19 21H8V7h11m0-2H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2m-3-4H4a2 2 0 0 0-2 2v14h2V3h12z" /></svg>`;
const ICON_RESTORE = w`<svg viewBox="0 0 24 24"><path d="M13 3a9 9 0 0 0-9 9H1l4 4 4-4H6a7 7 0 1 1 7 7c-1.9 0-3.6-.8-4.9-2l-1.4 1.4A9 9 0 1 0 13 3m-1 5v5l4 2 .7-1.2-3.2-1.9V8z" /></svg>`;
const ICON_BATTERY = w`<svg viewBox="0 0 24 24"><path d="M16.67 4H15V2H9v2H7.33C6.6 4 6 4.6 6 5.33v15.33C6 21.4 6.6 22 7.33 22h9.33c.74 0 1.34-.6 1.34-1.33V5.33C18 4.6 17.4 4 16.67 4" /></svg>`;
const ICON_VALVE = w`<svg viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7.76A4 4 0 1 0 15 16a4 4 0 0 0-2-3.24V5a1 1 0 0 1 2 0h2a3 3 0 0 0-3-3z" /></svg>`;
const ICON_WINDOW = w`<svg viewBox="0 0 24 24"><path d="M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1m7 2H5v6h6zm2 0v6h6V5zm-2 8H5v6h6zm2 0v6h6v-6z" /></svg>`;
const ICON_FLAME = w`<svg viewBox="0 0 24 24"><path d="M17.66 11.2c-.23-.3-.51-.56-.77-.82-.67-.6-1.43-1.03-2.07-1.66C13.33 7.26 13 4.85 13.95 3c-.95.23-1.78.75-2.49 1.32-2.59 2.08-3.61 5.75-2.39 8.9.04.1.08.2.08.33 0 .22-.15.42-.35.5-.23.1-.47.04-.66-.12a.6.6 0 0 1-.14-.17c-1.13-1.43-1.31-3.48-.55-5.12C5.78 10 4.87 12.3 5 14.47c.06.5.12 1 .29 1.5.14.6.41 1.2.71 1.73 1.08 1.73 2.95 2.97 4.96 3.22 2.14.27 4.43-.12 6.07-1.6 1.83-1.66 2.47-4.32 1.53-6.6l-.13-.26c-.21-.46-.77-1.26-.77-1.26" /></svg>`;
const ICON_THERMOMETER = w`<svg viewBox="0 0 24 24"><path d="M15 13V5a3 3 0 0 0-6 0v8a5 5 0 1 0 6 0m-3-9a1 1 0 0 1 1 1v3h-2V5a1 1 0 0 1 1-1" /></svg>`;
const ICON_LOCK = w`<svg viewBox="0 0 24 24"><path d="M12 17a2 2 0 0 0 2-2 2 2 0 0 0-2-2 2 2 0 0 0-2 2 2 2 0 0 0 2 2m6-9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2h1V6a5 5 0 0 1 10 0v2zM12 3a3 3 0 0 0-3 3v2h6V6a3 3 0 0 0-3-3" /></svg>`;
const scheduleCardStyles = i$4`
  .setpoints {
    margin: 12px 0;
  }
  .embedded-editor {
    margin: 8px 0;
    padding-top: 8px;
    border-top: 1px solid var(--divider-color, #eee);
  }
  .embedded-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 6px;
  }
  .track.editable {
    height: 22px;
    overflow: visible;
  }
  .bar.edit {
    display: flex;
    touch-action: none;
  }
  .grip {
    display: block;
  }
  .grip.body {
    flex: 1 1 auto;
    cursor: grab;
  }
  .grip.start,
  .grip.end {
    flex: 0 0 8px;
    cursor: ew-resize;
    background: rgba(0, 0, 0, 0.25);
  }
  .grip.start {
    border-radius: 3px 0 0 3px;
  }
  .grip.end {
    border-radius: 0 3px 3px 0;
  }
  .eday {
    padding: 6px 0;
    border-bottom: 1px solid var(--divider-color, #eee);
  }
  .eday.invalid {
    background: var(--danfoss-invalid-bg, rgba(198, 40, 40, 0.06));
    border-radius: 6px;
  }
  .eday-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .counter {
    flex: 0 0 auto;
    font-size: max(12px, 0.75rem);
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color);
    min-width: 2.4rem;
    text-align: right;
  }
  .counter.invalid {
    color: color-mix(in srgb, var(--error-color, #db4437) 60%, var(--primary-text-color));
    font-weight: 600;
  }
  .ranges {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 6px 0 0 calc(2.6rem + 8px);
  }
  .range {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .field {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .field-label {
    font-size: max(12px, 0.7rem);
    color: var(--secondary-text-color);
  }
  input[type="time"] {
    font: inherit;
    font-size: max(12px, 0.85rem);
    padding: 4px 6px;
    border-radius: 6px;
    border: 1px solid var(--divider-color, #ccc);
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color, #000);
    color-scheme: light dark;
  }
  .dash {
    color: var(--secondary-text-color);
  }
  .range-tools {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 2px;
  }
  .errors {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 6px 0 0 calc(2.6rem + 8px);
  }
  .err {
    font-size: max(12px, 0.75rem);
    color: color-mix(in srgb, var(--error-color, #db4437) 60%, var(--primary-text-color));
  }
  .note {
    font-size: max(12px, 0.72rem);
    color: var(--secondary-text-color);
    margin: 6px 0 0 calc(2.6rem + 8px);
  }
  .copy-panel {
    margin: 8px 0 2px calc(2.6rem + 8px);
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--secondary-background-color, #f3f3f3);
  }
  .copy-head {
    font-size: max(12px, 0.8rem);
    font-weight: 500;
    margin-bottom: 6px;
  }
  .copy-days {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
  }
  .copy-opt {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: max(12px, 0.8rem);
    color: var(--primary-text-color);
  }
  .copy-opt.all {
    font-weight: 500;
    flex: 0 0 100%;
  }
  .copy-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 8px;
  }
  @media (max-width: 480px) {
    .range {
      gap: 6px;
    }
    .ranges,
    .errors,
    .note,
    .copy-panel {
      margin-left: 0;
    }
  }
`;
async function fetchInfo(hass) {
  try {
    return await hass.callWS({ type: "danfoss_ally_cloud/info" });
  } catch {
    return null;
  }
}
const naturalOrder = new Intl.Collator(void 0, { numeric: true });
let tickets = 0;
const readTicket = () => tickets += 1;
async function fetchRooms(hass) {
  return await readRooms(hass) ?? [];
}
async function readRooms(hass) {
  try {
    const res = await hass.callWS({
      type: "danfoss_ally_cloud/rooms"
    });
    return (res?.rooms ?? []).map((room) => ({
      ...room,
      heads: [...room.heads ?? []].sort((a2, b2) => naturalOrder.compare(a2.name, b2.name))
    }));
  } catch {
    return null;
  }
}
async function fetchOverview(hass) {
  try {
    return await hass.callWS({ type: "danfoss_ally_cloud/overview" });
  } catch {
    return null;
  }
}
function pickRoom(rooms, roomId) {
  if (!roomId) {
    return void 0;
  }
  return rooms.find((room) => room.id === roomId);
}
async function fetchSchedule(hass, target, refresh = false) {
  try {
    return await hass.callWS({
      type: "danfoss_ally_cloud/schedule/get",
      target,
      refresh
    });
  } catch {
    return null;
  }
}
class ScheduleCommandError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "ScheduleCommandError";
  }
}
function toCommandError(err) {
  if (err && typeof err === "object" && "code" in err) {
    const e2 = err;
    return new ScheduleCommandError(
      typeof e2.code === "string" ? e2.code : "unknown",
      typeof e2.message === "string" ? e2.message : String(e2.code)
    );
  }
  return new ScheduleCommandError("unknown", err instanceof Error ? err.message : String(err));
}
async function validateSchedule(hass, days) {
  try {
    return await hass.callWS({
      type: "danfoss_ally_cloud/schedule/validate",
      days
    });
  } catch {
    return null;
  }
}
async function setSchedule(hass, target, days) {
  try {
    return await hass.callWS({
      type: "danfoss_ally_cloud/schedule/set",
      target,
      days
    });
  } catch (err) {
    throw toCommandError(err);
  }
}
async function restoreSchedule(hass, target) {
  try {
    return await hass.callWS({
      type: "danfoss_ally_cloud/schedule/restore",
      target
    });
  } catch (err) {
    throw toCommandError(err);
  }
}
async function subscribeJobs(hass, callback) {
  if (!hass.connection) {
    return () => {
    };
  }
  try {
    return await hass.connection.subscribeMessage(callback, {
      type: "danfoss_ally_cloud/jobs/subscribe"
    });
  } catch {
    return () => {
    };
  }
}
async function setSensorRoom(hass, sensor, roomId) {
  try {
    return await hass.callWS({
      type: "danfoss_ally_cloud/sensor/set_room",
      sensor,
      room_id: roomId
    });
  } catch (err) {
    throw toCommandError(err);
  }
}
async function linkRelayRoom(hass, relay, roomId, linked2) {
  try {
    return await hass.callWS({
      type: "danfoss_ally_cloud/relay/link_room",
      relay,
      room_id: roomId,
      linked: linked2
    });
  } catch (err) {
    throw toCommandError(err);
  }
}
async function fetchCircuits(hass) {
  try {
    const res = await hass.callWS({
      type: "danfoss_ally_cloud/heating/circuits"
    });
    return res?.circuits ?? [];
  } catch (err) {
    throw toCommandError(err);
  }
}
async function fetchHeatingAnalysis(hass, request) {
  const message = { type: "danfoss_ally_cloud/heating/analysis", ...request };
  try {
    return await hass.callWS({ ...message, volumes: true });
  } catch (err) {
    const refused = toCommandError(err);
    if (refused.code !== "invalid_format") {
      throw refused;
    }
  }
  try {
    return await hass.callWS(message);
  } catch (err) {
    throw toCommandError(err);
  }
}
async function saveVolume(hass, fields) {
  try {
    const res = await hass.callWS({
      type: "danfoss_ally_cloud/heating/volumes/save",
      ...fields
    });
    return res.volume;
  } catch (err) {
    throw toCommandError(err);
  }
}
async function deleteVolumes(hass, volumes) {
  try {
    await hass.callWS({ type: "danfoss_ally_cloud/heating/volumes/delete", volumes });
  } catch (err) {
    throw toCommandError(err);
  }
}
async function saveProbes(hass, fields) {
  try {
    await hass.callWS({ type: "danfoss_ally_cloud/heating/probes/save", ...fields });
  } catch (err) {
    throw toCommandError(err);
  }
}
const JOURNAL = "danfoss_ally_cloud/heating/journal";
async function callJournal(hass, command, fields = {}) {
  try {
    return await hass.callWS({ type: `${JOURNAL}${command}`, ...fields });
  } catch (err) {
    throw toCommandError(err);
  }
}
async function fetchJournal(hass) {
  return (await callJournal(hass, "")).changes;
}
async function saveChange(hass, fields, change) {
  const res = await (change ? callJournal(hass, "/update", { ...fields, change }) : callJournal(hass, "/add", fields));
  return res.change;
}
async function deleteChange(hass, change) {
  await callJournal(hass, "/delete", { change });
}
async function compareChange(hass, change) {
  return callJournal(hass, "/compare", { change });
}
var __defProp$a = Object.defineProperty;
var __getOwnPropDesc$a = Object.getOwnPropertyDescriptor;
var __decorateClass$a = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc$a(target, key) : target;
  for (var i3 = decorators.length - 1, decorator; i3 >= 0; i3--)
    if (decorator = decorators[i3])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp$a(target, key, result);
  return result;
};
let DanfossAllyScheduleCardEditor = class extends i$1 {
  constructor() {
    super(...arguments);
    this._config = {};
    this._rooms = [];
    this._loaded = false;
  }
  setConfig(config) {
    this._config = { ...config };
  }
  updated(changed) {
    if (changed.has("hass") && this.hass && !this._loaded) {
      this._loaded = true;
      void this._load();
    }
  }
  async _load() {
    if (this.hass) {
      this._rooms = await fetchRooms(this.hass);
    }
  }
  _roomChanged(ev) {
    const value = ev.target.value;
    const config = { ...this._config, room_id: value };
    this._config = config;
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config },
        bubbles: true,
        composed: true
      })
    );
  }
  render() {
    return b`
      <div class="editor">
        <label for="room">${t$1(this.hass, "pick_room")}</label>
        <select id="room" @change=${this._roomChanged}>
          <option value="" ?selected=${!this._config.room_id}>—</option>
          ${this._rooms.map(
      (room) => b`
              <option value=${room.id} ?selected=${room.id === this._config.room_id}>
                ${room.name}
              </option>
            `
    )}
        </select>
        ${this._rooms.length === 0 ? b`<div class="hint">${t$1(this.hass, "rooms_unavailable")}</div>` : A}
      </div>
    `;
  }
};
DanfossAllyScheduleCardEditor.styles = i$4`
    :host {
      display: block;
    }
    .editor {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 0;
    }
    label {
      font-weight: 500;
      color: var(--primary-text-color);
    }
    select {
      padding: 8px;
      border-radius: 6px;
      border: 1px solid var(--divider-color, #ccc);
      background: var(--card-background-color, #fff);
      color: var(--primary-text-color, #000);
      font: inherit;
    }
    .hint {
      color: var(--secondary-text-color);
      font-size: 0.9rem;
    }
  `;
__decorateClass$a([
  n2({ attribute: false })
], DanfossAllyScheduleCardEditor.prototype, "hass", 2);
__decorateClass$a([
  r$1()
], DanfossAllyScheduleCardEditor.prototype, "_config", 2);
__decorateClass$a([
  r$1()
], DanfossAllyScheduleCardEditor.prototype, "_rooms", 2);
__decorateClass$a([
  r$1()
], DanfossAllyScheduleCardEditor.prototype, "_loaded", 2);
DanfossAllyScheduleCardEditor = __decorateClass$a([
  customElement("danfoss-ally-schedule-card-editor")
], DanfossAllyScheduleCardEditor);
const SNAP_MINUTES = 5;
const MIN_RANGE_MINUTES = SNAP_MINUTES;
const LAST_MINUTE = 23 * 60 + 59;
function formatHHMM(minutes) {
  const m2 = (Math.round(minutes) % 1440 + 1440) % 1440;
  const h2 = Math.floor(m2 / 60);
  return `${String(h2).padStart(2, "0")}:${String(m2 % 60).padStart(2, "0")}`;
}
function snapMinutes(minutes) {
  const snapped = Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES;
  return Math.max(0, Math.min(LAST_MINUTE, snapped));
}
function replace(ranges, index, next) {
  return ranges.map((r2, i3) => i3 === index ? next : r2);
}
function sortRanges(ranges) {
  return [...ranges].sort(
    (a2, b2) => (parseHHMM(a2.start) ?? Infinity) - (parseHHMM(b2.start) ?? Infinity)
  );
}
function sortIndexedRanges(ranges) {
  return ranges.map((range, index) => ({ range, index })).sort(
    (a2, b2) => (parseHHMM(a2.range.start) ?? Infinity) - (parseHHMM(b2.range.start) ?? Infinity)
  );
}
function firstFreeSlot(ranges, durationMin = 60) {
  const parsed = ranges.map((r2) => ({ s: parseHHMM(r2.start), e: parseHHMM(r2.end) })).filter(
    (r2) => r2.s !== null && r2.e !== null && r2.e > r2.s
  ).sort((a2, b2) => a2.s - b2.s);
  let cursor = 0;
  for (const r2 of parsed) {
    if (r2.s - cursor >= durationMin) {
      return { start: cursor, end: cursor + durationMin };
    }
    cursor = Math.max(cursor, r2.e);
  }
  if (1440 - cursor >= durationMin) {
    return { start: cursor, end: cursor + durationMin };
  }
  return null;
}
function addRange(ranges) {
  if (ranges.length === 0) {
    return [{ start: "08:00", end: "17:00" }];
  }
  const slot = firstFreeSlot(ranges, 60);
  if (!slot) {
    return ranges;
  }
  return sortRanges([
    ...ranges,
    { start: formatHHMM(slot.start), end: formatHHMM(slot.end) }
  ]);
}
function deleteRange(ranges, index) {
  return ranges.filter((_2, i3) => i3 !== index);
}
function moveRange(ranges, index, deltaMin) {
  const r2 = ranges[index];
  if (!r2) {
    return ranges;
  }
  const s2 = parseHHMM(r2.start);
  const e2 = parseHHMM(r2.end);
  if (s2 === null || e2 === null) {
    return ranges;
  }
  const dur = e2 - s2;
  let ns = snapMinutes(s2 + deltaMin);
  if (ns + dur > LAST_MINUTE) {
    ns = LAST_MINUTE - dur;
  }
  if (ns < 0) {
    ns = 0;
  }
  return replace(ranges, index, { start: formatHHMM(ns), end: formatHHMM(ns + dur) });
}
function resizeRange(ranges, index, edge, deltaMin) {
  const r2 = ranges[index];
  if (!r2) {
    return ranges;
  }
  const s2 = parseHHMM(r2.start);
  const e2 = parseHHMM(r2.end);
  if (s2 === null || e2 === null) {
    return ranges;
  }
  if (edge === "start") {
    const ns = Math.min(snapMinutes(s2 + deltaMin), e2 - MIN_RANGE_MINUTES);
    return replace(ranges, index, { start: formatHHMM(Math.max(0, ns)), end: r2.end });
  }
  const ne = Math.max(snapMinutes(e2 + deltaMin), s2 + MIN_RANGE_MINUTES);
  return replace(ranges, index, { start: r2.start, end: formatHHMM(Math.min(LAST_MINUTE, ne)) });
}
function setRangeTime(ranges, index, edge, value) {
  const r2 = ranges[index];
  if (!r2) {
    return ranges;
  }
  return replace(ranges, index, edge === "start" ? { ...r2, start: value } : { ...r2, end: value });
}
function cloneDays(days) {
  const out = {};
  for (const [day, ranges] of Object.entries(days)) {
    out[day] = ranges.map((r2) => ({ ...r2 }));
  }
  return out;
}
function copyDay(days, from, targets) {
  const source = (days[from] ?? []).map((r2) => ({ ...r2 }));
  const out = cloneDays(days);
  for (const target of targets) {
    if (target !== from) {
      out[target] = source.map((r2) => ({ ...r2 }));
    }
  }
  return out;
}
function fingerprint(ranges) {
  return sortRanges(ranges).map((r2) => `${r2.start}-${r2.end}`).join("|");
}
function rangesEqual(a2, b2) {
  return fingerprint(a2) === fingerprint(b2);
}
function modifiedDays(original, draft, dayKeys) {
  return dayKeys.filter((day) => !rangesEqual(original[day] ?? [], draft[day] ?? []));
}
const guards = /* @__PURE__ */ new Set();
let staying = false;
function withoutAsking(change) {
  staying = true;
  try {
    change();
  } finally {
    staying = false;
  }
}
const navigation = () => globalThis.navigation;
function confirmLeave(only) {
  const unsaved = (only ? [only] : [...guards]).filter((g2) => g2.unsaved);
  const first = unsaved[0];
  if (!first) {
    return true;
  }
  if (globalThis.confirm?.(first.question()) === false) {
    return false;
  }
  unsaved.forEach((g2) => g2.discard());
  return true;
}
function holdLeave(guard) {
  if (guards.size === 0 && typeof window !== "undefined") {
    window.addEventListener("click", onClick, true);
    navigation()?.addEventListener("navigate", onNavigate);
  }
  guards.add(guard);
}
function releaseLeave(guard) {
  if (guards.delete(guard) && guards.size === 0 && typeof window !== "undefined") {
    window.removeEventListener("click", onClick, true);
    navigation()?.removeEventListener("navigate", onNavigate);
  }
}
function leavingLink(ev) {
  if (ev.defaultPrevented || ev.button > 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) {
    return false;
  }
  const link = ev.composedPath().find((n3) => n3.tagName === "A" && n3.hasAttribute("href"));
  return link !== void 0 && (!link.target || link.target === "_self") && !link.hasAttribute("download") && link.origin === location.origin && link.pathname !== location.pathname;
}
function onClick(ev) {
  if (leavingLink(ev) && !confirmLeave()) {
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }
}
function onNavigate(event) {
  const ev = event;
  if (!staying && ev.cancelable && ev.destination.sameDocument && new URL(ev.destination.url).pathname !== location.pathname && !confirmLeave()) {
    ev.preventDefault();
  }
}
const ADJUSTABLE_MODES = /* @__PURE__ */ new Set(["at_home", "leaving_home"]);
const SETPOINT_STEP = 0.5;
const LOW_BATTERY_PERCENT = 10;
function isLowBattery(head) {
  if ((head.faults ?? []).some((f2) => f2.code === "E14" || f2.code === "E15")) {
    return true;
  }
  return head.battery != null && head.battery <= LOW_BATTERY_PERCENT;
}
function canAdjustSetpoint(room) {
  return Boolean(
    room.writable && room.climate_entity_id && room.mode && ADJUSTABLE_MODES.has(room.mode) && room.setpoint != null
  );
}
function steppedSetpoint(current, direction) {
  const next = current + direction * SETPOINT_STEP;
  return Math.round(next / SETPOINT_STEP) * SETPOINT_STEP;
}
function requestSetpoint(pending, current, value) {
  return { value, before: [...pending ? [...pending.before, pending.value] : [], current] };
}
function requestAnswered(request, setpoint) {
  return setpoint != null && (setpoint === request.value || !request.before.includes(setpoint));
}
const HOLIDAY_MODES = /* @__PURE__ */ new Set(["holiday", "holiday_sat"]);
function headMode(head, room) {
  return head.mode_displayed ?? room?.mode ?? null;
}
function heldByHoliday(head, room) {
  return head.schedule_active === false && head.mode_displayed === null && HOLIDAY_MODES.has(room?.mode ?? "");
}
function roomNeedsRestore(room) {
  return room.heads.some((h2) => h2.schedule_active === false && !heldByHoliday(h2, room));
}
const MAX_TRANSITIONS_PER_DAY = 6;
function countTransitions(ranges) {
  const starts = new Set(ranges.map((r2) => r2.start));
  let count = 0;
  for (const r2 of ranges) {
    if (r2.start !== 0) {
      count += 1;
    }
    if (!starts.has(r2.end)) {
      count += 1;
    }
  }
  return { count, impliedMidnight: ranges.length > 0 && !starts.has(0) };
}
function validateDay(ranges, day = null) {
  const errors = [];
  const parsed = [];
  for (const range of ranges) {
    const start = parseHHMM(range.start);
    const end = parseHHMM(range.end);
    if (start === null || end === null) {
      errors.push({ code: "invalid_time", day });
      continue;
    }
    if (start >= end) {
      errors.push({ code: "empty_or_reversed", day });
      continue;
    }
    parsed.push({ start, end });
  }
  parsed.sort((a2, b2) => a2.start - b2.start);
  for (let i3 = 1; i3 < parsed.length; i3 += 1) {
    if (parsed[i3].start < parsed[i3 - 1].end) {
      errors.push({ code: "overlap", day });
      break;
    }
  }
  const { count, impliedMidnight } = countTransitions(parsed);
  if (count > MAX_TRANSITIONS_PER_DAY) {
    errors.push({ code: "too_many_transitions", day });
  }
  return {
    transitions: count,
    impliedMidnight,
    valid: errors.length === 0,
    errors
  };
}
var __defProp$9 = Object.defineProperty;
var __getOwnPropDesc$9 = Object.getOwnPropertyDescriptor;
var __decorateClass$9 = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc$9(target, key) : target;
  for (var i3 = decorators.length - 1, decorator; i3 >= 0; i3--)
    if (decorator = decorators[i3])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp$9(target, key, result);
  return result;
};
let DanfossAllyScheduleCard = class extends i$1 {
  constructor() {
    super(...arguments);
    this.embedded = false;
    this._rooms = [];
    this._info = null;
    this._schedule = null;
    this._loaded = false;
    this._refreshing = false;
    this._ready = false;
    this._editing = false;
    this._draft = null;
    this._saving = false;
    this._error = null;
    this._job = null;
    this._restoring = false;
    this._copyFrom = null;
    this._copyTargets = /* @__PURE__ */ new Set();
    this._serverValidation = null;
    this._unsubscribe = null;
    this._subscribing = false;
    this._validateTimer = null;
    this._validateSeq = 0;
    this._editSeq = 0;
    this._heldConfig = null;
    this._guard = /* @__PURE__ */ ((card) => ({
      get unsaved() {
        return card.unsaved;
      },
      question: () => t$1(card.hass, card._saving ? "leave_saving" : "leave_confirm"),
      discard: () => card._leaveEdit(true)
    }))(this);
    this._onBeforeUnload = (ev) => {
      if (this.unsaved) {
        ev.preventDefault();
        ev.returnValue = t$1(this.hass, "beforeunload");
      }
    };
    this._onDragMove = (ev) => {
      if (!this._drag || !this._draft || ev.pointerId !== this._drag.pointerId) {
        return;
      }
      const { day, index, mode, startX, trackWidth, orig } = this._drag;
      const deltaMin = (ev.clientX - startX) / trackWidth * 1440;
      const next = mode === "move" ? moveRange(orig, index, deltaMin) : resizeRange(orig, index, mode, deltaMin);
      this._setDay(day, next);
    };
    this._onDragEnd = (ev) => {
      if (!this._drag || ev.pointerId !== this._drag.pointerId) {
        return;
      }
      if (this._draft) {
        const day = this._drag.day;
        this._setDay(day, sortRanges(this._draft[day] ?? []));
      }
      this._teardownDrag();
    };
    this._onDragCancel = (ev) => {
      if (!this._drag || ev.pointerId !== this._drag.pointerId) {
        return;
      }
      if (this._draft) {
        this._setDay(this._drag.day, this._drag.orig);
      }
      this._teardownDrag();
    };
  }
  static getConfigElement() {
    return document.createElement("danfoss-ally-schedule-card-editor");
  }
  static getStubConfig() {
    return { room_id: "" };
  }
  setConfig(config) {
    if (!config) {
      throw new Error("Configuration invalide");
    }
    const roomChanged = config.room_id !== this._config?.room_id;
    if (this._editing && roomChanged) {
      const refused = this._heldConfig?.room_id === config.room_id && this.unsaved;
      if (refused || !confirmLeave(this._guard)) {
        this._heldConfig = config;
        return;
      }
      this._leaveEdit(false);
    }
    this._heldConfig = null;
    this._config = config;
    if (roomChanged && this._loaded) {
      this._schedule = null;
      this._job = null;
      this._error = null;
      this._ready = false;
      void this._load();
    }
  }
  getCardSize() {
    return this._editing ? 12 : 6;
  }
  /** Démarre l'édition (appelable par un parent tel que `danfoss-ally-room-card`). */
  beginEdit() {
    this._beginEdit();
  }
  /** Des jours sont modifiés et pas enregistrés. */
  get unsaved() {
    return this._editing && this._modified.length > 0;
  }
  /** Un envoi attend sa réponse. */
  get saving() {
    return this._saving;
  }
  /** Peut-on fermer cet éditeur ? Demande s'il y a quelque chose à perdre ; oui l'abandonne. */
  confirmLeave() {
    return confirmLeave(this._guard);
  }
  /** Demande la sortie d'édition avec confirmation si des jours ont été modifiés. */
  cancelEdit() {
    this._cancelEdit();
  }
  connectedCallback() {
    super.connectedCallback();
    if (this._loaded) {
      void this._subscribe();
    }
    if (this._editing) {
      this._holdPage();
    }
  }
  /** L'éditeur est ouvert : toute sortie demande avant de perdre une modification. */
  _holdPage() {
    if (this.isConnected === false) {
      return;
    }
    globalThis.addEventListener?.("beforeunload", this._onBeforeUnload);
    holdLeave(this._guard);
  }
  _releasePage() {
    globalThis.removeEventListener?.("beforeunload", this._onBeforeUnload);
    releaseLeave(this._guard);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this._unsubscribe?.();
    this._unsubscribe = null;
    this._teardownDrag();
    this._releasePage();
  }
  updated(changed) {
    if (changed.has("hass") && this.hass && !this._loaded) {
      this._loaded = true;
      void this._load();
    }
  }
  get _target() {
    const id = this._config?.room_id;
    return id ? { type: "room", id } : void 0;
  }
  async _load() {
    if (!this.hass) {
      return;
    }
    const target = this._target;
    const roomId = this._config?.room_id;
    const [info, rooms, schedule] = await Promise.all([
      fetchInfo(this.hass),
      this.embedded ? Promise.resolve([]) : fetchRooms(this.hass),
      target ? fetchSchedule(this.hass, target) : Promise.resolve(null)
    ]);
    if (roomId !== this._config?.room_id) {
      return;
    }
    this._info = info;
    if (!this.embedded) {
      this._rooms = rooms;
    }
    this._schedule = schedule;
    this._ready = true;
    if (this.embedded && !this._editing && this._isAdmin && this._schedule) {
      this._beginEdit();
    }
    await this._subscribe();
  }
  /** Suivi des lots d'écriture (si la connexion WS le permet) ; le parent s'en charge en mode imbriqué. */
  async _subscribe() {
    if (!this.hass || this.embedded || this._unsubscribe || this._subscribing) {
      return;
    }
    this._subscribing = true;
    try {
      this._unsubscribe = await subscribeJobs(this.hass, (job) => this._onJob(job));
    } finally {
      this._subscribing = false;
    }
  }
  _onJob(job) {
    if (job.target?.id === this._config?.room_id) {
      this._job = job;
    }
  }
  async _refresh() {
    const target = this._target;
    if (!this.hass || !target || this._refreshing) {
      return;
    }
    this._refreshing = true;
    try {
      const schedule = await fetchSchedule(this.hass, target, true);
      if (schedule && target.id === this._config?.room_id) {
        this._schedule = schedule;
      }
    } finally {
      this._refreshing = false;
    }
  }
  _reload() {
    globalThis.location?.reload();
  }
  // --- Cycle d'édition ---
  get _isAdmin() {
    return this._info !== null && this._info.is_admin;
  }
  get _modified() {
    if (!this._draft || !this._schedule) {
      return [];
    }
    return modifiedDays(this._schedule.days, this._draft, DAY_KEYS);
  }
  get _allValid() {
    if (!this._draft) {
      return true;
    }
    return DAY_KEYS.every((day) => validateDay(this._draft[day] ?? [], day).valid);
  }
  _beginEdit() {
    if (!this._schedule || !this._isAdmin || this._saving) {
      return;
    }
    this._editSeq += 1;
    this._draft = cloneDays(this._schedule.days);
    this._editing = true;
    this._error = null;
    this._copyFrom = null;
    this._holdPage();
  }
  _leaveEdit(notifyParent = true, saved = false) {
    this._editing = false;
    this._editSeq += 1;
    this._validateSeq += 1;
    this._draft = null;
    this._copyFrom = null;
    this._serverValidation = null;
    this._error = null;
    if (this._validateTimer) {
      clearTimeout(this._validateTimer);
      this._validateTimer = null;
    }
    this._releasePage();
    if (notifyParent) {
      this._notifyParent(saved);
    }
    const held = this._heldConfig;
    if (held) {
      this._heldConfig = null;
      this.setConfig(held);
    }
  }
  _notifyParent(saved, error = null) {
    if (!this.embedded) {
      return;
    }
    this.dispatchEvent(
      new CustomEvent("schedule-edit-close", {
        // Le programme n'est remonté qu'après un enregistrement : à l'annulation,
        // le parent garde sa propre lecture (peut-être plus fraîche que la nôtre).
        detail: { schedule: saved ? this._schedule : null, job: this._job, saved, error },
        bubbles: true,
        composed: true
      })
    );
  }
  _cancelEdit() {
    if (this.unsaved) {
      confirmLeave(this._guard);
      return;
    }
    this._leaveEdit(true);
  }
  _setDay(day, ranges) {
    if (!this._draft || this._saving) {
      return;
    }
    this._draft = { ...this._draft, [day]: ranges };
    this._queueServerValidate();
  }
  /** Validation serveur (débatée) des jours modifiés, en plus de la locale. */
  _queueServerValidate() {
    if (!this.hass) {
      return;
    }
    if (this._validateTimer) {
      clearTimeout(this._validateTimer);
    }
    this._validateTimer = setTimeout(() => {
      void this._runServerValidate();
    }, 300);
  }
  async _runServerValidate() {
    if (!this.hass || !this._draft) {
      return;
    }
    const days = {};
    for (const day of this._modified) {
      days[day] = this._draft[day];
    }
    const seq = ++this._validateSeq;
    const result = await validateSchedule(this.hass, days);
    if (seq !== this._validateSeq || !this._editing) {
      return;
    }
    this._serverValidation = result;
  }
  // --- Opérations d'édition ---
  _addRange(day) {
    if (!this._draft) {
      return;
    }
    this._setDay(day, addRange(this._draft[day] ?? []));
  }
  _deleteRange(day, index) {
    if (!this._draft) {
      return;
    }
    this._setDay(day, deleteRange(this._draft[day] ?? [], index));
  }
  _onTimeInput(day, index, edge, ev) {
    if (!this._draft) {
      return;
    }
    const value = ev.target.value;
    if (!value) {
      return;
    }
    this._setDay(day, setRangeTime(this._draft[day] ?? [], index, edge, value));
  }
  // --- Copier un jour ---
  _openCopy(day) {
    this._copyFrom = this._copyFrom === day ? null : day;
    this._copyTargets = /* @__PURE__ */ new Set();
  }
  _toggleCopyTarget(day) {
    const next = new Set(this._copyTargets);
    if (next.has(day)) {
      next.delete(day);
    } else {
      next.add(day);
    }
    this._copyTargets = next;
  }
  _toggleCopyAll() {
    if (!this._copyFrom) {
      return;
    }
    const others = DAY_KEYS.filter((d2) => d2 !== this._copyFrom);
    this._copyTargets = this._copyTargets.size === others.length ? /* @__PURE__ */ new Set() : new Set(others);
  }
  _applyCopy() {
    if (!this._draft || this._saving || !this._copyFrom || this._copyTargets.size === 0) {
      return;
    }
    this._draft = copyDay(this._draft, this._copyFrom, [...this._copyTargets]);
    this._copyFrom = null;
    this._copyTargets = /* @__PURE__ */ new Set();
    this._queueServerValidate();
  }
  // --- Enregistrement / retour au programme ---
  async _save() {
    const target = this._target;
    if (!this.hass || !target || !this._draft || this._saving) {
      return;
    }
    const modified = this._modified;
    if (modified.length === 0 || !this._allValid) {
      return;
    }
    this._saving = true;
    this._error = null;
    const edit = this._editSeq;
    const days = {};
    for (const day of modified) {
      days[day] = sortRanges(this._draft[day] ?? []);
    }
    try {
      const job = await setSchedule(this.hass, target, days);
      if (target.id !== this._config?.room_id) {
        return;
      }
      this._job = job;
      if (this._schedule) {
        this._schedule = { ...this._schedule, days: { ...this._schedule.days, ...days } };
      }
      if (edit === this._editSeq) {
        this._leaveEdit(true, true);
      } else {
        this._notifyParent(true);
      }
    } catch (err) {
      if (target.id !== this._config?.room_id) {
        return;
      }
      const code = err instanceof ScheduleCommandError ? err.code : "unknown";
      this._error = errorText(this.hass, code, { max: MAX_TRANSITIONS_PER_DAY });
      if (edit !== this._editSeq) {
        this._notifyParent(false, this._error);
      }
    } finally {
      this._saving = false;
    }
  }
  async _restore() {
    const target = this._target;
    if (!this.hass || !target || this._restoring) {
      return;
    }
    this._restoring = true;
    this._error = null;
    try {
      this._job = await restoreSchedule(this.hass, target);
    } catch (err) {
      const code = err instanceof ScheduleCommandError ? err.code : "unknown";
      this._error = errorText(this.hass, code);
    } finally {
      this._restoring = false;
    }
  }
  // --- Glisser-déposer (pointeur) : déplacer / redimensionner une plage ---
  _onBarPointerDown(day, index, mode, ev) {
    if (!this._draft || this._saving) {
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    const handle = ev.currentTarget;
    const track = handle.closest(".track");
    if (!track) {
      return;
    }
    this._drag = {
      pointerId: ev.pointerId,
      day,
      index,
      mode,
      startX: ev.clientX,
      trackWidth: track.getBoundingClientRect().width || 1,
      orig: (this._draft[day] ?? []).map((r2) => ({ ...r2 }))
    };
    handle.setPointerCapture?.(ev.pointerId);
    globalThis.addEventListener?.("pointermove", this._onDragMove);
    globalThis.addEventListener?.("pointerup", this._onDragEnd);
    globalThis.addEventListener?.("pointercancel", this._onDragCancel);
  }
  _teardownDrag() {
    this._drag = void 0;
    globalThis.removeEventListener?.("pointermove", this._onDragMove);
    globalThis.removeEventListener?.("pointerup", this._onDragEnd);
    globalThis.removeEventListener?.("pointercancel", this._onDragCancel);
  }
  // --- Rendu ---
  render() {
    if (this.embedded) {
      return this._renderEmbedded();
    }
    const room = pickRoom(this._rooms, this._config?.room_id);
    const showReload = needsReload(CARD_VERSION, this._info?.version);
    const readOnly = this._info !== null && !this._info.is_admin;
    return b`
      <ha-card>
        <div class="content">
          ${showReload ? renderReloadBanner(this.hass, () => this._reload()) : A}
          <div class="titlebar">
            <div class="room">${this._roomTitle(room)}</div>
            ${this._renderActions(room)}
          </div>
          ${readOnly ? b`<div class="hint">${t$1(this.hass, "read_only")}</div>` : A}
          ${this._error ? b`<div class="banner error" role="alert">${this._error}</div>` : A}
          ${this._renderBody(room)}
        </div>
      </ha-card>
    `;
  }
  /** Rendu allégé quand l'éditeur est déplié dans `danfoss-ally-room-card`. */
  _renderEmbedded() {
    return b`
      <div class="embedded-editor">
        ${this._error ? b`<div class="banner error" role="alert">${this._error}</div>` : A}
        ${this._editing && this._draft ? b`
              <div class="embedded-bar">
                <span class="read-at">
                  ${this._modified.length > 0 ? t$1(this.hass, "unsaved_hint") : t$1(this.hass, "no_changes")}
                </span>
                ${this._renderEditButtons()}
              </div>
              ${this._renderEditor()}
            ` : b`
              <div class="embedded-bar">
                <span class="read-at">
                  ${this._ready ? t$1(this.hass, "schedule_unavailable") : A}
                </span>
                <div class="actions">
                  <button class="btn ghost" @click=${this._cancelEdit}>
                    ${t$1(this.hass, "cancel")}
                  </button>
                </div>
              </div>
            `}
      </div>
    `;
  }
  _renderEditButtons() {
    const canSave = this._modified.length > 0 && this._allValid && !this._saving;
    return b`
      <div class="actions">
        <button class="btn ghost" @click=${this._cancelEdit} ?disabled=${this._saving}>
          ${t$1(this.hass, "cancel")}
        </button>
        <button class="btn primary" @click=${this._save} ?disabled=${!canSave}>
          ${ICON_SAVE}<span>${this._saving ? t$1(this.hass, "saving") : t$1(this.hass, "save")}</span>
        </button>
      </div>
    `;
  }
  _renderActions(room) {
    if (!this._isAdmin || !this._schedule) {
      return A;
    }
    if (this._editing) {
      return this._renderEditButtons();
    }
    const needsRestore = room !== void 0 && roomNeedsRestore(room);
    return b`
      <div class="actions">
        ${needsRestore ? b`<button
              class="btn ghost"
              @click=${this._restore}
              ?disabled=${this._restoring}
              title=${t$1(this.hass, "restore_hint")}
            >
              ${ICON_RESTORE}<span>${t$1(this.hass, "restore_schedule")}</span>
            </button>` : A}
        <button class="btn primary" @click=${this._beginEdit} ?disabled=${this._saving}>
          ${ICON_EDIT}<span>${t$1(this.hass, "edit")}</span>
        </button>
      </div>
    `;
  }
  _renderBody(room) {
    if (this._rooms.length === 0 && !this._config?.room_id) {
      return b`<div class="hint">${t$1(this.hass, "rooms_unavailable")}</div>`;
    }
    const schedule = this._schedule;
    const comfort = schedule?.comfort ?? room?.comfort ?? null;
    const setback = schedule?.setback ?? room?.setback ?? null;
    return b`
      ${renderSetpoints(this.hass, comfort, setback)}
      ${this._editing && this._draft ? this._renderEditor() : schedule ? renderReadGrid(this.hass, schedule) : b`<div class="hint">${t$1(this.hass, "schedule_unavailable")}</div>`}
      ${this._renderHeads(room)}
      ${renderJobBanner(this.hass, this._job)}
      ${this._editing ? this._renderUnsavedHint() : renderCardFooter(
      this.hass,
      schedule,
      Boolean(this.hass && this._target),
      this._refreshing,
      () => void this._refresh()
    )}
    `;
  }
  _roomTitle(room) {
    if (room) {
      return room.name;
    }
    if (this._schedule?.name) {
      return this._schedule.name;
    }
    if (this._config?.room_id) {
      return t$1(this.hass, "unknown_room", { id: this._config.room_id });
    }
    return t$1(this.hass, "no_room");
  }
  // --- Grille d'édition (lot 5) ---
  _renderEditor() {
    return b`
      <div class="grid editing">
        ${renderScale()}
        ${DAY_KEYS.map((day) => this._renderEditDay(day))}
      </div>
    `;
  }
  _renderEditDay(day) {
    const ranges = this._draft[day] ?? [];
    const result = validateDay(ranges, day);
    const bars = indexedDayBars(ranges);
    const counterClass = result.valid ? "counter" : "counter invalid";
    const codes = this._dayErrorCodes(day, result.errors.map((e2) => e2.code));
    const indexedRanges = sortIndexedRanges(ranges);
    return b`
      <div class="eday ${result.valid ? "" : "invalid"}">
        <div class="eday-row">
          <span class="day-label">${dayLabel(this.hass, day)}</span>
          <div class="track editable">
            ${bars.map((bar) => this._renderEditBar(day, bar))}
          </div>
          <span
            class=${counterClass}
            aria-label=${t$1(this.hass, "transitions_aria", {
      day: dayLabel(this.hass, day),
      n: result.transitions,
      max: MAX_TRANSITIONS_PER_DAY
    })}
          >
            ${t$1(this.hass, "transitions_count", {
      n: result.transitions,
      max: MAX_TRANSITIONS_PER_DAY
    })}
          </span>
        </div>
        <div class="ranges">
          ${indexedRanges.map(({ range, index }) => this._rangeRow(day, index, range))}
          <div class="range-tools">
            <button
              class="btn tiny"
              @click=${() => this._addRange(day)}
              ?disabled=${this._saving}
            >
              ${ICON_PLUS}<span>${t$1(this.hass, "add_range")}</span>
            </button>
            <button
              class="btn tiny"
              @click=${() => this._openCopy(day)}
              ?disabled=${ranges.length === 0 || this._saving}
              aria-expanded=${this._copyFrom === day ? "true" : "false"}
            >
              ${ICON_COPY}<span>${t$1(this.hass, "copy_day")}</span>
            </button>
          </div>
        </div>
        ${codes.length > 0 ? b`<div class="errors">
              ${codes.map(
      (code) => b`<span class="err">${errorText(this.hass, code, {
        max: MAX_TRANSITIONS_PER_DAY
      })}</span>`
    )}
            </div>` : result.impliedMidnight && result.transitions === MAX_TRANSITIONS_PER_DAY ? b`<div class="note">${t$1(this.hass, "midnight_note")}</div>` : A}
        ${this._copyFrom === day ? this._renderCopyPanel(day) : A}
      </div>
    `;
  }
  /** Codes d'erreur à afficher : union locale + serveur, sans doublon. */
  _dayErrorCodes(day, localCodes) {
    const codes = new Set(localCodes);
    for (const e2 of this._serverValidation?.errors ?? []) {
      if (e2.day === day) {
        codes.add(e2.code);
      }
    }
    return [...codes];
  }
  _renderEditBar(day, bar) {
    const index = bar.index;
    return b`
      <div class="bar edit" style="left:${bar.leftPct}%;width:${bar.widthPct}%">
        <span
          class="grip start"
          @pointerdown=${(ev) => this._onBarPointerDown(day, index, "start", ev)}
        ></span>
        <span
          class="grip body"
          @pointerdown=${(ev) => this._onBarPointerDown(day, index, "move", ev)}
          title=${t$1(this.hass, "range_label", { start: bar.start, end: bar.end })}
        ></span>
        <span
          class="grip end"
          @pointerdown=${(ev) => this._onBarPointerDown(day, index, "end", ev)}
        ></span>
      </div>
    `;
  }
  _rangeRow(day, index, r2) {
    return b`
      <div class="range">
        <label class="field">
          <span class="field-label">${t$1(this.hass, "range_start")}</span>
          <input
            type="time"
            step="300"
            .value=${r2.start}
            ?disabled=${this._saving}
            @change=${(ev) => this._onTimeInput(day, index, "start", ev)}
          />
        </label>
        <span class="dash">–</span>
        <label class="field">
          <span class="field-label">${t$1(this.hass, "range_end")}</span>
          <input
            type="time"
            step="300"
            .value=${r2.end}
            ?disabled=${this._saving}
            @change=${(ev) => this._onTimeInput(day, index, "end", ev)}
          />
        </label>
        <button
          class="btn icon"
          @click=${() => this._deleteRange(day, index)}
          ?disabled=${this._saving}
          aria-label=${t$1(this.hass, "delete_range")}
          title=${t$1(this.hass, "delete_range")}
        >
          ${ICON_TRASH}
        </button>
      </div>
    `;
  }
  _renderCopyPanel(day) {
    const others = DAY_KEYS.filter((d2) => d2 !== day);
    const allSelected = this._copyTargets.size === others.length;
    return b`
      <div class="copy-panel">
        <div class="copy-head">${t$1(this.hass, "copy_heading", { day: dayLabel(this.hass, day) })}</div>
        <div class="copy-days">
          <label class="copy-opt all">
            <input type="checkbox" .checked=${allSelected} @change=${this._toggleCopyAll} />
            <span>${t$1(this.hass, "copy_select_all")}</span>
          </label>
          ${others.map(
      (d2) => b`
              <label class="copy-opt">
                <input
                  type="checkbox"
                  .checked=${this._copyTargets.has(d2)}
                  @change=${() => this._toggleCopyTarget(d2)}
                />
                <span>${dayLabel(this.hass, d2)}</span>
              </label>
            `
    )}
        </div>
        <div class="copy-actions">
          <button class="btn ghost tiny" @click=${() => this._openCopy(day)}>
            ${t$1(this.hass, "copy_cancel")}
          </button>
          <button
            class="btn primary tiny"
            @click=${this._applyCopy}
            ?disabled=${this._copyTargets.size === 0 || this._saving}
          >
            ${t$1(this.hass, "copy_apply")}
          </button>
        </div>
      </div>
    `;
  }
  _renderUnsavedHint() {
    const dirty = this._modified.length > 0;
    return b`
      <div class="footer edit-footer">
        <span class="read-at">${dirty ? t$1(this.hass, "unsaved_hint") : t$1(this.hass, "no_changes")}</span>
        <span class="version">${t$1(this.hass, "version", { version: CARD_VERSION })}</span>
      </div>
    `;
  }
  // --- Têtes ---
  _renderHeads(room) {
    const heads = room?.heads ?? [];
    return b`
      <div class="heads">
        <div class="heads-title">${t$1(this.hass, "heads_heading")}</div>
        ${heads.length === 0 ? b`<div class="hint">${t$1(this.hass, "heads_none")}</div>` : b`<div class="heads-list">${heads.map((head) => this._renderHead(head, room))}</div>`}
      </div>
    `;
  }
  _renderHead(head, room) {
    const jobHead = this._job?.heads.find((h2) => h2.device_id === head.device_id);
    return b`
      <div class="head">
        <span class="head-name">${head.name}</span>
        <span class="badges">
          ${jobHead ? this._renderJobBadge(jobHead.status) : A}
          ${renderBadge(
      head.online ? "ok" : "off",
      head.online ? ICON_WIFI : ICON_WIFI_OFF,
      t$1(this.hass, head.online ? "head_online" : "head_offline")
    )}
          ${head.schedule_active !== null && !heldByHoliday(head, room) ? renderBadge(
      head.schedule_active ? "ok" : "muted",
      head.schedule_active ? ICON_CHECK : ICON_MINUS,
      t$1(this.hass, head.schedule_active ? "head_schedule_on" : "head_schedule_off")
    ) : A}
          ${head.inconsistent ? renderBadge("warn", ICON_ALERT, t$1(this.hass, "head_inconsistent")) : A}
          ${head.mounting ? renderBadge("muted", ICON_WRENCH, t$1(this.hass, "head_mounting")) : A}
        </span>
      </div>
    `;
  }
  _renderJobBadge(status) {
    const map = {
      pending: { kind: "muted", key: "head_job_pending" },
      applied: { kind: "ok", key: "head_job_applied" },
      mismatch: { kind: "warn", key: "head_job_mismatch" },
      unreachable: { kind: "off", key: "head_job_unreachable" },
      unverified: { kind: "muted", key: "head_job_unverified" }
    };
    const m2 = map[status] ?? map.pending;
    const label = t$1(this.hass, m2.key);
    return b`<span class="pill ${m2.kind}" title=${label}>${label}</span>`;
  }
};
DanfossAllyScheduleCard.styles = [cardSharedStyles, scheduleCardStyles];
__decorateClass$9([
  n2({ attribute: false })
], DanfossAllyScheduleCard.prototype, "hass", 2);
__decorateClass$9([
  n2({ type: Boolean })
], DanfossAllyScheduleCard.prototype, "embedded", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_config", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_rooms", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_info", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_schedule", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_loaded", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_refreshing", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_ready", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_editing", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_draft", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_saving", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_error", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_job", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_restoring", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_copyFrom", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_copyTargets", 2);
__decorateClass$9([
  r$1()
], DanfossAllyScheduleCard.prototype, "_serverValidation", 2);
DanfossAllyScheduleCard = __decorateClass$9([
  customElement("danfoss-ally-schedule-card")
], DanfossAllyScheduleCard);
const ALLY_PLATFORM = "danfoss_ally_cloud";
const DUPLICATE_PLATFORMS = /* @__PURE__ */ new Set(["danfoss_ally"]);
const FEATURE_TARGET_TEMPERATURE = 1;
const DEFAULT_STEP = 0.5;
const KEYS_TEMPERATURE = ["local_temperature", "temperature"];
const KEYS_BATTERY = ["battery"];
const KEYS_BATTERY_LOW = ["battery_low"];
const KEYS_VALVE = ["pi_heating_demand", "valve_opening"];
const KEYS_WINDOW_STATE = ["window_open_internal", "open_window_detected"];
const KEYS_WINDOW_BINARY = ["window_open_external", "window_open", "window"];
const KEYS_WINDOW_SWITCH = ["window_open_external", "external_window_sensor"];
const KEYS_WINDOW_DETECTION = ["window_open_feature", "window_detection"];
const KEYS_HEAT = ["heat_required"];
const KEYS_LINK = ["linkquality"];
const KEYS_EXTERNAL = ["external_measured_room_sensor", "external_temperature_sensor"];
const EXTERNAL_NONE = -8e3;
const EXTERNAL_MAX = 3500;
const EXTERNAL_NONE_C = -80;
const EXTERNAL_MAX_C = 35;
const WINDOW_OPEN_STATES = /* @__PURE__ */ new Set(["open", "external_open", "external"]);
const UNAVAILABLE$1 = /* @__PURE__ */ new Set(["unavailable", "unknown", ""]);
function domainOf(entityId) {
  return entityId.split(".", 1)[0];
}
function objectId(entityId) {
  const dot = entityId.indexOf(".");
  return dot < 0 ? entityId : entityId.slice(dot + 1);
}
function num(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const n3 = Number(value);
    return Number.isFinite(n3) ? n3 : null;
  }
  return null;
}
function matchesKey(entry, keys) {
  const oid = objectId(entry.entity_id);
  return keys.some(
    (key) => entry.translation_key === key || oid === key || oid.endsWith(`_${key}`)
  );
}
function entityArea(hass, entityId) {
  const entry = hass.entities?.[entityId];
  if (!entry) {
    return null;
  }
  if (entry.area_id) {
    return entry.area_id;
  }
  return entry.device_id && hass.devices?.[entry.device_id]?.area_id || null;
}
function isAllyEntity(hass, entityId) {
  return hass.entities?.[entityId]?.platform === ALLY_PLATFORM;
}
function climateName(hass, entityId) {
  const friendly = hass.states?.[entityId]?.attributes.friendly_name;
  if (typeof friendly === "string" && friendly) {
    return friendly;
  }
  return hass.entities?.[entityId]?.name || entityId;
}
function visibleClimates(hass) {
  return Object.values(hass.entities ?? {}).filter(
    (e2) => domainOf(e2.entity_id) === "climate" && !e2.hidden
  );
}
function byName(hass) {
  return (a2, b2) => climateName(hass, a2).localeCompare(climateName(hass, b2));
}
function climatesInArea(hass, areaId) {
  return visibleClimates(hass).map((e2) => e2.entity_id).filter((id) => entityArea(hass, id) === areaId).sort(byName(hass));
}
function roomHeadDevices(hass, rooms) {
  const out = /* @__PURE__ */ new Set();
  for (const head of rooms.flatMap((room) => room.heads)) {
    for (const entityId of Object.values(head.reading_entities ?? {})) {
      const device = hass.entities?.[entityId]?.device_id;
      if (device) {
        out.add(device);
      }
    }
  }
  return out;
}
function areasWithClimates(hass, foreignOnly = false, shown = /* @__PURE__ */ new Set()) {
  const byArea = /* @__PURE__ */ new Map();
  for (const entry of visibleClimates(hass)) {
    if (foreignOnly && entry.platform === ALLY_PLATFORM) {
      continue;
    }
    if (entry.device_id && shown.has(entry.device_id)) {
      continue;
    }
    const area = entityArea(hass, entry.entity_id);
    if (!area || !hass.areas?.[area]) {
      continue;
    }
    byArea.set(area, [...byArea.get(area) ?? [], entry.entity_id]);
  }
  return [...byArea.entries()].map(([area_id, ids]) => ({
    area_id,
    name: hass.areas?.[area_id]?.name ?? area_id,
    entity_ids: ids.sort(byName(hass))
  })).sort((a2, b2) => a2.name.localeCompare(b2.name));
}
function allyRoomsInArea(hass, rooms, areaId) {
  return rooms.filter(
    (room) => room.climate_entity_id && entityArea(hass, room.climate_entity_id) === areaId
  );
}
function siblings(hass, entityId) {
  const deviceId = hass.entities?.[entityId]?.device_id;
  if (!deviceId) {
    return [];
  }
  const out = [];
  for (const entry of Object.values(hass.entities ?? {})) {
    if (entry.device_id !== deviceId || entry.entity_id === entityId) {
      continue;
    }
    const state = hass.states?.[entry.entity_id];
    if (state && !UNAVAILABLE$1.has(state.state)) {
      out.push({ entry, state });
    }
  }
  return out;
}
function deviceClass(s2) {
  return s2.state.attributes.device_class;
}
function pick(list, domain, deviceClasses, keys) {
  const inDomain = list.filter((s2) => domainOf(s2.entry.entity_id) === domain);
  return inDomain.find((s2) => deviceClasses.includes(String(deviceClass(s2)))) ?? inDomain.find((s2) => matchesKey(s2.entry, keys));
}
function headExtras(hass, entityId) {
  const list = siblings(hass, entityId);
  const battery = num(pick(list, "sensor", ["battery"], KEYS_BATTERY)?.state.state);
  const batteryLow = pick(list, "binary_sensor", ["battery"], KEYS_BATTERY_LOW);
  const valve = num(pick(list, "sensor", [], KEYS_VALVE)?.state.state);
  let window2 = null;
  const windowBinary = pick(list, "binary_sensor", ["window"], KEYS_WINDOW_BINARY) ?? pick(list, "switch", [], KEYS_WINDOW_SWITCH);
  const windowState = pick(list, "sensor", [], KEYS_WINDOW_STATE);
  if (windowState) {
    const said = windowState.state.state.toLowerCase();
    const detects = pick(list, "switch", [], KEYS_WINDOW_DETECTION)?.state.state !== "off";
    window2 = WINDOW_OPEN_STATES.has(said) && (detects || said !== "open");
  }
  if (windowBinary) {
    window2 = Boolean(window2) || windowBinary.state.state === "on";
  }
  const heat = pick(list, "binary_sensor", [], KEYS_HEAT);
  const link = num(pick(list, "sensor", [], KEYS_LINK)?.state.state);
  return {
    external_temperature: externalTemperature(hass, entityId, list),
    battery,
    low_battery: batteryLow?.state.state === "on" || battery !== null && battery <= LOW_BATTERY_PERCENT,
    valve_opening: valve,
    window_open: window2,
    heat_required: heat ? heat.state.state === "on" : null,
    linkquality: link
  };
}
function externalTemperature(hass, entityId, list) {
  const entity = pick(list, "number", [], KEYS_EXTERNAL) ?? pick(list, "sensor", [], KEYS_EXTERNAL);
  const raw = num(
    entity ? entity.state.state : hass.states?.[entityId]?.attributes.external_measured_room_sensor
  );
  if (raw === null) {
    return null;
  }
  if (entity?.state.attributes.unit_of_measurement === "°C") {
    return raw <= EXTERNAL_NONE_C || raw > EXTERNAL_MAX_C ? null : Math.round(raw * 10) / 10;
  }
  if (raw <= EXTERNAL_NONE || raw > EXTERNAL_MAX) {
    return null;
  }
  return Math.round(raw / 10) / 10;
}
function fallbackTemperature(hass, entityId) {
  const list = siblings(hass, entityId).filter((s2) => !s2.entry.entity_category);
  return num(pick(list, "sensor", ["temperature"], KEYS_TEMPERATURE)?.state.state);
}
function climateView(hass, entityId) {
  const st = hass.states?.[entityId];
  if (!st) {
    return null;
  }
  const a2 = st.attributes;
  const available = !UNAVAILABLE$1.has(st.state);
  const features = num(a2.supported_features) ?? 0;
  const step = num(a2.target_temp_step) ?? DEFAULT_STEP;
  return {
    entity_id: entityId,
    name: climateName(hass, entityId),
    ally: isAllyEntity(hass, entityId),
    duplicate: DUPLICATE_PLATFORMS.has(hass.entities?.[entityId]?.platform ?? ""),
    available,
    current: num(a2.current_temperature) ?? fallbackTemperature(hass, entityId),
    target: num(a2.temperature),
    action: typeof a2.hvac_action === "string" ? a2.hvac_action : null,
    hvac_mode: st.state,
    min: num(a2.min_temp) ?? 7,
    max: num(a2.max_temp) ?? 35,
    step: step > 0 ? step : DEFAULT_STEP,
    supports_target: (features & FEATURE_TARGET_TEMPERATURE) !== 0,
    extras: headExtras(hass, entityId)
  };
}
function climateDevices(hass) {
  const out = /* @__PURE__ */ new Set();
  for (const e2 of Object.values(hass.entities ?? {})) {
    if (domainOf(e2.entity_id) === "climate" && e2.device_id) {
      out.add(e2.device_id);
    }
  }
  return out;
}
const round1 = (x2) => Math.round(x2 * 10) / 10;
function roomSensors$1(hass, areaId) {
  const excluded = climateDevices(hass);
  const temps = [];
  const hums = [];
  for (const entry of Object.values(hass.entities ?? {})) {
    if (domainOf(entry.entity_id) !== "sensor" || entry.hidden || entry.entity_category || entry.platform === ALLY_PLATFORM || DUPLICATE_PLATFORMS.has(entry.platform ?? "") || entry.device_id && excluded.has(entry.device_id) || entityArea(hass, entry.entity_id) !== areaId) {
      continue;
    }
    const st = hass.states?.[entry.entity_id];
    const value = st && !UNAVAILABLE$1.has(st.state) ? num(st.state) : null;
    if (value === null) {
      continue;
    }
    const dc = st?.attributes.device_class;
    if (dc === "temperature") {
      temps.push(value);
    } else if (dc === "humidity") {
      hums.push(value);
    }
  }
  const mean2 = (xs) => xs.reduce((s2, x2) => s2 + x2, 0) / xs.length;
  return {
    temperature: temps.length ? round1(mean2(temps)) : null,
    temperature_count: temps.length,
    temperature_min: temps.length ? round1(Math.min(...temps)) : null,
    temperature_max: temps.length ? round1(Math.max(...temps)) : null,
    humidity: hums.length ? Math.round(mean2(hums)) : null,
    humidity_count: hums.length
  };
}
function canAdjustClimate(view) {
  return !view.ally && !view.duplicate && view.available && view.hvac_mode !== "off" && view.supports_target && view.target !== null;
}
function steppedClimateTarget(view, direction) {
  if (!canAdjustClimate(view) || view.target === null) {
    return null;
  }
  const raw = Math.round((view.target + direction * view.step) / view.step) * view.step;
  const next = Number(Math.min(view.max, Math.max(view.min, raw)).toFixed(2));
  return next === view.target ? null : next;
}
function areaSummary(hass, entityIds) {
  const views = entityIds.map((id) => climateView(hass, id)).filter((v2) => v2 !== null);
  const live = views.filter((v2) => v2.available);
  const temps = live.map((v2) => v2.current).filter((x2) => x2 !== null);
  const targets = live.map((v2) => v2.target).filter((x2) => x2 !== null);
  return {
    count: views.length,
    temperature: temps.length ? Math.round(temps.reduce((s2, x2) => s2 + x2, 0) / temps.length * 10) / 10 : null,
    setpoint_min: targets.length ? Math.min(...targets) : null,
    setpoint_max: targets.length ? Math.max(...targets) : null,
    heating: live.filter((v2) => v2.action === "heating" || v2.action === "preheating").length,
    offline: views.length - live.length,
    low_battery: views.filter((v2) => v2.extras.low_battery).length,
    window_open: views.filter((v2) => v2.extras.window_open).length
  };
}
function areaClimateLine(hass, summary) {
  const degrees = (value) => `${numberText(hass, value)} °C`;
  const { temperature, setpoint_min: lo, setpoint_max: hi } = summary;
  if (temperature === null && lo === null) {
    return null;
  }
  const left = temperature === null ? "–" : degrees(temperature);
  if (lo === null || hi === null) {
    return left;
  }
  const right = lo === hi ? degrees(lo) : `${numberText(hass, lo)}–${degrees(hi)}`;
  return `${left} → ${right}`;
}
const roomCardStyles = i$4`
  h2.room {
    margin: 0;
    font-size: 1.1rem;
  }
  .climate {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin: 12px 0 4px;
  }
  .metric {
    display: flex;
    flex-direction: column;
  }
  .big {
    font-size: 2rem;
    font-weight: 300;
    line-height: 1.1;
    color: var(--primary-text-color);
  }
  .metric-label {
    font-size: max(12px, 0.85rem);
    color: var(--secondary-text-color);
  }
  .requested {
    font-size: 0.9rem;
    text-align: right;
    color: var(--primary-text-color);
  }
  .setpoint {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .target {
    font-size: 1.4rem;
    font-variant-numeric: tabular-nums;
    min-width: 3.5rem;
    text-align: center;
    color: var(--primary-text-color);
  }
  .step {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border: 1px solid var(--divider-color, #e0e0e0);
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    cursor: pointer;
  }
  .step svg {
    width: 20px;
    height: 20px;
    fill: currentColor;
  }
  .step:hover:not(:disabled) {
    background: var(--secondary-background-color, #f0f0f0);
  }
  .step:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .step.small {
    width: 28px;
    height: 28px;
  }
  .step.small svg {
    width: 16px;
    height: 16px;
  }
  @media (max-width: 600px) {
    .requested {
      text-align: left;
    }
  }
  @media (max-width: 600px), (pointer: coarse) {
    .step,
    .step.small {
      width: 44px;
      height: 44px;
    }
  }
  .climate-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 0;
    border-top: 1px solid var(--divider-color, #eee);
  }
  .climate-row:first-child {
    border-top: none;
  }
  .row-top,
  .row-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .row-now {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
  }
  .row-temp {
    font-size: 1.1rem;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
  }
  .row-action {
    font-size: max(12px, 0.8rem);
    color: var(--secondary-text-color);
  }
  .row-note {
    font-size: max(12px, 0.8rem);
    color: var(--secondary-text-color);
  }
  .room-sensor {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
    color: var(--primary-text-color);
  }
  .room-sensor svg {
    width: 18px;
    height: 18px;
    fill: var(--secondary-text-color);
    align-self: center;
  }
  .room-sensor-value {
    font-size: 1.4rem;
    font-weight: 300;
    font-variant-numeric: tabular-nums;
  }
  .room-sensor-label {
    font-size: max(12px, 0.85rem);
    color: var(--secondary-text-color);
  }
  .row-target {
    font-variant-numeric: tabular-nums;
    min-width: 3rem;
    text-align: center;
    color: var(--primary-text-color);
  }
`;
function roomHeads(room, rooms) {
  if (room.kind === "single_head") {
    const id = room.head_id ?? room.id;
    return [{ id, name: room.head_name ?? room.name, online: room.online !== false, head: null }];
  }
  const full = rooms.find((r2) => r2.id === room.id);
  return (full?.heads ?? []).map((head) => ({
    id: head.device_id,
    name: head.name,
    online: head.online,
    head
  }));
}
function roomSensors(home, roomId) {
  return (home.sensors ?? []).filter((s2) => s2.room_id === roomId);
}
function unplacedSensors(home) {
  return (home.sensors ?? []).filter(
    (s2) => s2.room_id === null || !home.rooms.some((r2) => r2.id === s2.room_id)
  );
}
function findElement(overview, rooms, deviceId) {
  for (const home of overview?.homes ?? []) {
    for (const room of home.rooms) {
      const hit = roomHeads(room, rooms).find((h2) => h2.id === deviceId);
      if (hit) {
        return { kind: "head", id: hit.id, name: hit.name, online: hit.online, home, room, head: hit.head };
      }
    }
    const sensor = (home.sensors ?? []).find((s2) => s2.device_id === deviceId);
    if (sensor) {
      const room = home.rooms.find((r2) => r2.id === sensor.room_id) ?? null;
      return { kind: "sensor", id: deviceId, name: sensor.name, online: sensor.online, home, room, sensor };
    }
    const relay = home.relays.find((r2) => r2.device_id === deviceId);
    if (relay) {
      return { kind: "relay", id: deviceId, name: relay.name, online: relay.online !== false, home, relay };
    }
    const gateway = home.gateways.find((g2) => g2.device_id === deviceId);
    if (gateway) {
      return { kind: "gateway", id: deviceId, name: gateway.name, online: gateway.online, home, gateway };
    }
  }
  return null;
}
function roomDeviceIdent(groupId) {
  return `group_${groupId}`;
}
function haDeviceId(hass, ident) {
  for (const device of Object.values(hass?.devices ?? {})) {
    if ((device.identifiers ?? []).some(([domain, id]) => domain === ALLY_PLATFORM && id === ident)) {
      return device.id;
    }
  }
  return null;
}
function roundedReading(hass, value, digits = 1) {
  return numberText(hass, value, digits);
}
const ENTITY_GROUPS = ["controls", "config", "diagnostic"];
const UNAVAILABLE = /* @__PURE__ */ new Set(["unavailable", "unknown", ""]);
function shortName(friendly, deviceName) {
  if (deviceName && friendly.toLowerCase().startsWith(`${deviceName.toLowerCase()} `)) {
    const rest = friendly.slice(deviceName.length + 1).trim();
    if (rest) {
      return rest.charAt(0).toUpperCase() + rest.slice(1);
    }
  }
  return friendly;
}
function deviceEntities(hass, deviceId) {
  const out = { controls: [], config: [], diagnostic: [] };
  const device = hass?.devices?.[deviceId];
  const deviceName = device?.name_by_user || device?.name || null;
  for (const entry of Object.values(hass?.entities ?? {})) {
    if (entry.device_id !== deviceId || entry.hidden) {
      continue;
    }
    const st = hass?.states?.[entry.entity_id];
    if (!st) {
      continue;
    }
    const friendly = st.attributes.friendly_name;
    const unit = st.attributes.unit_of_measurement;
    const group = entry.entity_category === "config" ? "config" : entry.entity_category === "diagnostic" ? "diagnostic" : "controls";
    out[group].push({
      entity_id: entry.entity_id,
      name: shortName(
        typeof friendly === "string" && friendly ? friendly : entry.name || entry.entity_id,
        deviceName
      ),
      state: st.state,
      unit: typeof unit === "string" && unit ? unit : null,
      available: !UNAVAILABLE.has(st.state)
    });
  }
  for (const group of ENTITY_GROUPS) {
    out[group].sort((a2, b2) => a2.name.localeCompare(b2.name) || a2.entity_id.localeCompare(b2.entity_id));
  }
  return out;
}
const READINGS = [
  { key: "temperature", group: "controls", label: "reading_temperature" },
  { key: "valve_opening", group: "controls", label: "reading_valve_opening" },
  { key: "window", group: "controls", label: "reading_window" },
  { key: "battery", group: "diagnostic", label: "reading_battery" },
  { key: "heat_required", group: "diagnostic", label: "reading_heat_required" }
];
const WINDOW_LABELS = {
  open: "reading_window_open",
  external_open: "reading_window_open",
  closed: "reading_window_closed"
};
function windowBlind(head) {
  return !!head && !head.window_open && (head.radiator_covered === true || head.window_detection === false);
}
function withHeadReadings(hass, groups, head) {
  const blind = windowBlind(head) ? t$1(hass, "head_window_blind") : null;
  const switchedOff = head?.window_detection === false;
  const ownRow = (row) => {
    const isWindow = hass?.states?.[row.entity_id]?.attributes.device_class === "window";
    return blind && isWindow && (row.state === "off" || row.state === "unknown") ? { ...row, available: true, text: blind } : row;
  };
  const out = { controls: groups.controls.map(ownRow), config: [...groups.config], diagnostic: [...groups.diagnostic] };
  for (const { key, group, label } of READINGS) {
    const entityId = head?.reading_entities?.[key];
    const st = entityId ? hass?.states?.[entityId] : void 0;
    if (!entityId || !st || hass?.entities?.[entityId]?.hidden) {
      continue;
    }
    const unit = st.attributes.unit_of_measurement;
    const stateLabel = key === "window" ? WINDOW_LABELS[st.state] : void 0;
    const unproven = stateLabel === "reading_window_closed" || switchedOff && st.state === "open";
    const text = unproven && blind ? blind : stateLabel ? t$1(hass, stateLabel) : null;
    out[group].push({
      entity_id: entityId,
      name: t$1(hass, label),
      state: st.state,
      unit: typeof unit === "string" && unit ? unit : null,
      available: !UNAVAILABLE.has(st.state),
      ...text ? { text } : {}
    });
  }
  for (const group of ENTITY_GROUPS) {
    out[group].sort((a2, b2) => a2.name.localeCompare(b2.name) || a2.entity_id.localeCompare(b2.entity_id));
  }
  return out;
}
function entityCount(groups) {
  return ENTITY_GROUPS.reduce((n3, g2) => n3 + groups[g2].length, 0);
}
var __defProp$8 = Object.defineProperty;
var __getOwnPropDesc$8 = Object.getOwnPropertyDescriptor;
var __decorateClass$8 = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc$8(target, key) : target;
  for (var i3 = decorators.length - 1, decorator; i3 >= 0; i3--)
    if (decorator = decorators[i3])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp$8(target, key, result);
  return result;
};
let DanfossAllyRoomCardEditor = class extends i$1 {
  constructor() {
    super(...arguments);
    this._config = {};
    this._rooms = [];
    this._loaded = false;
  }
  setConfig(config) {
    this._config = { ...config };
  }
  updated(changed) {
    if (changed.has("hass") && this.hass && !this._loaded) {
      this._loaded = true;
      void this._load();
    }
  }
  async _load() {
    if (this.hass) {
      this._rooms = await fetchRooms(this.hass);
    }
  }
  get _areas() {
    return this.hass ? areasWithClimates(this.hass) : [];
  }
  _emit(config) {
    this._config = config;
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config },
        bubbles: true,
        composed: true
      })
    );
  }
  /** Une pièce choisie retire la zone (et inversement) : une seule source par carte. */
  _pick(key, value) {
    const rest = { ...this._config };
    delete rest.room_id;
    delete rest.area_id;
    this._emit(value ? { ...rest, [key]: value } : { ...rest, room_id: "" });
  }
  _roomChanged(ev) {
    this._pick("room_id", ev.target.value);
  }
  _areaChanged(ev) {
    this._pick("area_id", ev.target.value);
  }
  _writesChanged(ev) {
    const rest = { ...this._config };
    delete rest.allow_foreign_writes;
    this._emit(ev.target.checked ? { ...rest, allow_foreign_writes: true } : rest);
  }
  render() {
    const areas = this._areas;
    const roomId = this._config.area_id ? "" : this._config.room_id;
    return b`
      <div class="editor">
        <div class="hint">${t$1(this.hass, "pick_hint")}</div>
        <label for="room">${t$1(this.hass, "pick_room")}</label>
        <select id="room" @change=${this._roomChanged}>
          <option value="" ?selected=${!roomId}>—</option>
          ${this._rooms.map(
      (room) => b`
              <option value=${room.id} ?selected=${room.id === roomId}>${room.name}</option>
            `
    )}
        </select>
        ${this._rooms.length === 0 ? b`<div class="hint">${t$1(this.hass, "rooms_unavailable")}</div>` : A}
        <label for="area">${t$1(this.hass, "pick_area")}</label>
        <select id="area" @change=${this._areaChanged}>
          <option value="" ?selected=${!this._config.area_id}>—</option>
          ${areas.map(
      (area) => b`
              <option value=${area.area_id} ?selected=${area.area_id === this._config.area_id}>
                ${area.name} (${area.entity_ids.length})
              </option>
            `
    )}
        </select>
        ${areas.length === 0 ? b`<div class="hint">${t$1(this.hass, "areas_unavailable")}</div>` : A}
        ${this._config.area_id ? b`
              <label class="check">
                <input
                  id="writes"
                  type="checkbox"
                  .checked=${this._config.allow_foreign_writes === true}
                  @change=${this._writesChanged}
                />
                ${t$1(this.hass, "allow_foreign_writes")}
              </label>
              <div class="hint">${t$1(this.hass, "allow_foreign_writes_hint")}</div>
            ` : A}
      </div>
    `;
  }
};
DanfossAllyRoomCardEditor.styles = i$4`
    :host {
      display: block;
    }
    .editor {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 0;
    }
    label {
      font-weight: 500;
      color: var(--primary-text-color);
      margin-top: 6px;
    }
    select {
      padding: 8px;
      border-radius: 6px;
      border: 1px solid var(--divider-color, #ccc);
      background: var(--card-background-color, #fff);
      color: var(--primary-text-color, #000);
      font: inherit;
    }
    .hint {
      color: var(--secondary-text-color);
      font-size: 0.9rem;
    }
    label.check {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 400;
    }
  `;
__decorateClass$8([
  n2({ attribute: false })
], DanfossAllyRoomCardEditor.prototype, "hass", 2);
__decorateClass$8([
  r$1()
], DanfossAllyRoomCardEditor.prototype, "_config", 2);
__decorateClass$8([
  r$1()
], DanfossAllyRoomCardEditor.prototype, "_rooms", 2);
__decorateClass$8([
  r$1()
], DanfossAllyRoomCardEditor.prototype, "_loaded", 2);
DanfossAllyRoomCardEditor = __decorateClass$8([
  customElement("danfoss-ally-room-card-editor")
], DanfossAllyRoomCardEditor);
var __defProp$7 = Object.defineProperty;
var __getOwnPropDesc$7 = Object.getOwnPropertyDescriptor;
var __decorateClass$7 = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc$7(target, key) : target;
  for (var i3 = decorators.length - 1, decorator; i3 >= 0; i3--)
    if (decorator = decorators[i3])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp$7(target, key, result);
  return result;
};
let DanfossAllyRoomCard = class extends i$1 {
  constructor() {
    super(...arguments);
    this.inPanel = false;
    this._rooms = [];
    this._info = null;
    this._schedule = null;
    this._loaded = false;
    this._pending = true;
    this._refreshing = false;
    this._busy = false;
    this._requested = null;
    this._error = null;
    this._editing = false;
    this._job = null;
    this._busyClimate = null;
    this._loading = false;
    this._scheduleRead = null;
    this._unsubscribe = null;
    this._subscribing = false;
    this._sendingRoom = null;
    this._roomsTicket = 0;
    this._heldConfig = null;
  }
  static getConfigElement() {
    return document.createElement("danfoss-ally-room-card-editor");
  }
  static getStubConfig() {
    return { room_id: "" };
  }
  setConfig(config) {
    if (!config) {
      throw new Error("Configuration invalide");
    }
    const roomChanged = config.room_id !== this._config?.room_id || config.area_id !== this._config?.area_id;
    if (roomChanged) {
      const refused = this.unsaved && this._heldConfig?.room_id === config.room_id && this._heldConfig?.area_id === config.area_id;
      if (refused || this._schedCard?.confirmLeave?.() === false) {
        this._heldConfig = config;
        return;
      }
      this._editing = false;
      this._schedCard = void 0;
      this._requested = null;
    }
    this._heldConfig = null;
    this._config = config;
    if (roomChanged && this._loaded) {
      this._schedule = null;
      this._job = null;
      this._error = null;
      this._pending = true;
      void this._load();
    }
  }
  /** L'éditeur imbriqué a des modifications non enregistrées. */
  get unsaved() {
    return this._schedCard?.unsaved === true;
  }
  /**
   * Pièces que le panneau vient de lire (`ticket` : rang de cette lecture) : la carte montre le
   * même état que la page qui l'entoure. Ne touche ni au programme ni à l'éditeur ouvert.
   */
  showRooms(rooms, ticket) {
    if (ticket < this._roomsTicket || rooms.length === 0 && this._rooms.length > 0) {
      return;
    }
    this._roomsTicket = ticket;
    this._rooms = rooms;
    const request = this._request;
    if (request && requestAnswered(request, this._room?.setpoint)) {
      this._requested = null;
    }
  }
  getCardSize() {
    return this._editing ? 12 : 6;
  }
  connectedCallback() {
    super.connectedCallback();
    if (this._loaded) {
      void this._subscribe();
    }
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this._unsubscribe?.();
    this._unsubscribe = null;
  }
  updated(changed) {
    if (changed.has("hass") && this.hass) {
      if (!this._loaded) {
        this._loaded = true;
        void this._load();
      }
      if (this._schedCard) {
        this._schedCard.hass = this.hass;
      }
      const before = changed.get("hass");
      const target = this._roomTarget(this.hass);
      if (before && target !== void 0 && target !== this._roomTarget(before)) {
        void this._reloadRooms();
      }
      if (this._loaded && !this._loading && this._config?.area_id && this._roomId !== this._scheduleRoomId) {
        void this._loadSchedule();
      }
    }
  }
  /** Consigne du thermostat de la pièce telle que Home Assistant la connaît. */
  _roomTarget(hass) {
    const id = this._room?.climate_entity_id;
    return id ? hass.states?.[id]?.attributes.temperature : void 0;
  }
  /** Demande en attente pour la pièce affichée : en zone, la pièce de la carte peut changer. */
  get _request() {
    return this._requested?.room === this._roomId ? this._requested : null;
  }
  /** Clé de la configuration : une réponse lue pour une autre clé est jetée. */
  get _configKey() {
    return `${this._config?.room_id ?? ""}|${this._config?.area_id ?? ""}`;
  }
  /**
   * Pièce Ally de la carte : `room_id` s'il est donné, sinon la première pièce dont
   * le thermostat de pièce est dans la zone `area_id`.
   */
  get _roomId() {
    if (this._config?.room_id) {
      return this._config.room_id;
    }
    const area = this._config?.area_id;
    if (!area || !this.hass) {
      return void 0;
    }
    return allyRoomsInArea(this.hass, this._rooms, area)[0]?.id;
  }
  get _room() {
    return pickRoom(this._rooms, this._roomId);
  }
  get _target() {
    const id = this._roomId;
    return id ? { type: "room", id } : void 0;
  }
  get _isAdmin() {
    return this._info !== null && this._info.is_admin;
  }
  /**
   * Droit d'écrire un climate hors Ally : seulement si la configuration de la carte
   * l'active (`allow_foreign_writes`, désactivé par défaut), puis celui que donne
   * `info` (même règle que la carte), ou à défaut l'utilisateur du frontend. Jamais
   * vrai sans preuve.
   */
  get _canWriteForeign() {
    if (this._config?.allow_foreign_writes !== true) {
      return false;
    }
    if (this._info !== null) {
      return this._info.is_admin;
    }
    return this.hass?.user?.is_admin === true;
  }
  async _load() {
    if (!this.hass) {
      return;
    }
    const key = this._configKey;
    const target = this._config?.room_id ? this._target : void 0;
    const ticket = readTicket();
    this._loading = true;
    try {
      const [info, rooms, schedule] = await Promise.all([
        fetchInfo(this.hass),
        fetchRooms(this.hass),
        target ? fetchSchedule(this.hass, target) : Promise.resolve(null)
      ]);
      if (key !== this._configKey) {
        return;
      }
      this._info = info;
      this.showRooms(rooms, ticket);
      this._pending = false;
      this._schedule = schedule;
      this._scheduleRoomId = target?.id;
      if (!target && this._target) {
        await this._loadSchedule();
      }
    } finally {
      this._loading = false;
    }
    await this._subscribe();
  }
  /** (Re)lit le programme de la pièce courante (zone dont la pièce vient d'être résolue). */
  async _loadSchedule() {
    const target = this._target;
    const key = this._configKey;
    this._scheduleRoomId = target?.id;
    if (!this.hass || !target) {
      this._schedule = null;
      return;
    }
    const schedule = await fetchSchedule(this.hass, target);
    if (key === this._configKey && target.id === this._roomId) {
      this._schedule = schedule;
    }
  }
  async _subscribe() {
    if (!this.hass || this._unsubscribe || this._subscribing) {
      return;
    }
    this._subscribing = true;
    try {
      this._unsubscribe = await subscribeJobs(this.hass, (job) => this._onJob(job));
    } finally {
      this._subscribing = false;
    }
  }
  _onJob(job) {
    const id = this._roomId;
    if (id && job.target?.id === id) {
      this._job = job;
    }
  }
  async _reloadRooms() {
    if (this.hass) {
      const ticket = readTicket();
      this.showRooms(await fetchRooms(this.hass), ticket);
    }
  }
  async _refresh() {
    const target = this._target;
    if (!this.hass || !target || this._refreshing) {
      return;
    }
    this._refreshing = true;
    try {
      await Promise.all([this.refreshSchedule(), this._reloadRooms()]);
    } finally {
      this._refreshing = false;
    }
  }
  /**
   * Relit le programme à sa source : un geste de l'utilisateur, ici ou dans le panneau. Des appuis
   * répétés pendant une lecture lente ne la relancent pas.
   */
  refreshSchedule() {
    this._scheduleRead ??= this._readSchedule().finally(() => {
      this._scheduleRead = null;
    });
    return this._scheduleRead;
  }
  async _readSchedule() {
    const target = this._target;
    if (!this.hass || !target) {
      return;
    }
    const schedule = await fetchSchedule(this.hass, target, true);
    if (schedule && target.id === this._roomId) {
      this._schedule = schedule;
    }
  }
  async _adjust(direction) {
    const room = this._room;
    if (!this.hass?.callService || !room || !canAdjustSetpoint(room) || this._busy) {
      return;
    }
    const read = room.setpoint;
    const pending = this._request;
    const next = steppedSetpoint(pending?.value ?? read, direction);
    this._busy = true;
    this._error = null;
    try {
      await this.hass.callService("climate", "set_temperature", {
        entity_id: room.climate_entity_id,
        temperature: next
      });
      if (room.id !== this._roomId) {
        return;
      }
      this._requested = { ...requestSetpoint(pending, read, next), room: room.id };
      await this._reloadRooms();
    } catch (err) {
      const code = err instanceof ScheduleCommandError ? err.code : "unknown";
      this._error = errorText(this.hass, code);
    } finally {
      this._busy = false;
    }
  }
  /**
   * ± sur un climate HORS Ally (zone) : `climate.set_temperature`, administrateur,
   * au pas du climate et dans ses bornes. Aucun état optimiste : Home Assistant
   * pousse le nouvel état du climate.
   */
  async _adjustClimate(entityId, direction) {
    if (!this.hass?.callService || !this._canWriteForeign || this._busyClimate) {
      return;
    }
    const view = climateView(this.hass, entityId);
    const next = view ? steppedClimateTarget(view, direction) : null;
    if (!view || next === null) {
      return;
    }
    this._busyClimate = entityId;
    this._error = null;
    try {
      await this.hass.callService("climate", "set_temperature", {
        entity_id: entityId,
        temperature: next
      });
    } catch {
      this._error = t$1(this.hass, "climate_write_failed", { name: view.name });
    } finally {
      this._busyClimate = null;
    }
  }
  async _restore() {
    const target = this._target;
    if (!this.hass || !target || this._busy) {
      return;
    }
    this._busy = true;
    this._error = null;
    try {
      this._job = await restoreSchedule(this.hass, target);
      this._requested = null;
    } catch (err) {
      const code = err instanceof ScheduleCommandError ? err.code : "unknown";
      this._error = errorText(this.hass, code);
    } finally {
      this._busy = false;
    }
  }
  _toggleEdit() {
    if (this._editing) {
      if (this._schedCard?.cancelEdit) {
        this._schedCard.cancelEdit();
      } else {
        this._editing = false;
      }
      return;
    }
    const roomId = this._roomId;
    if (this._sendingRoom !== null && this._sendingRoom === roomId) {
      return;
    }
    this._error = null;
    const el = document.createElement("danfoss-ally-schedule-card");
    el.embedded = true;
    el.setConfig({ room_id: roomId ?? "" });
    el.hass = this.hass;
    el.addEventListener("schedule-edit-close", (ev) => {
      const current = this._schedCard === el;
      if (current && el.saving && !ev.detail?.saved) {
        this._sendingRoom = roomId ?? null;
      } else if (!current && this._sendingRoom === roomId) {
        this._sendingRoom = null;
      }
      if (this._roomId === void 0 || roomId === this._roomId) {
        if (ev.detail?.schedule) {
          this._schedule = ev.detail.schedule;
        }
        if (ev.detail?.job) {
          this._job = ev.detail.job;
        }
        if (ev.detail?.error) {
          this._error = ev.detail.error;
        }
      }
      if (!current) {
        return;
      }
      this._editing = false;
      this._schedCard = void 0;
      const held = this._heldConfig;
      if (held) {
        this._heldConfig = null;
        this.setConfig(held);
      }
    });
    this._schedCard = el;
    this._editing = true;
  }
  _reload() {
    globalThis.location?.reload();
  }
  // --- Rendu ---
  render() {
    const room = this._room;
    const showReload = needsReload(CARD_VERSION, this._info?.version);
    const readOnly = this._info !== null && !this._info.is_admin;
    const comfort = this._schedule?.comfort ?? room?.comfort ?? null;
    const setback = this._schedule?.setback ?? room?.setback ?? null;
    const areaMode = Boolean(this._config?.area_id);
    const loading = this._pending && !areaMode && !room && Boolean(this._config?.room_id);
    return b`
      <ha-card>
        <div class="content">
          ${showReload ? renderReloadBanner(this.hass, () => this._reload()) : A}
          <div class="titlebar">
            ${this.inPanel ? b`<h2 class="room">${t$1(this.hass, "room_schedule_title")}</h2>` : b`<div class="room">${loading ? t$1(this.hass, "loading") : this._title(room)}</div>`}
            ${this._renderActions(room)}
          </div>
          ${areaMode ? this._renderRoomSensors() : A}
          ${areaMode && room ? b`<div class="hint">${t$1(this.hass, "area_ally_room", { name: room.name })}</div>` : A}
          ${readOnly ? b`<div class="hint">${t$1(this.hass, "read_only")}</div>` : A}
          ${this._error ? b`<div class="banner error" role="alert">${this._error}</div>` : A}
          ${loading ? A : room || !areaMode || this._editing ? this._renderAllyBody(room, comfort, setback) : A}
          ${areaMode ? this._renderAreaClimates(room) : A}
          ${this.inPanel ? this._renderScheduleRead() : room || !areaMode ? renderCardFooter(
      this.hass,
      this._schedule,
      Boolean(this._target),
      this._refreshing,
      () => void this._refresh()
    ) : b`<div class="footer">
                <span class="version">${t$1(this.hass, "version", { version: CARD_VERSION })}</span>
              </div>`}
        </div>
      </ha-card>
    `;
  }
  /** Pièce Ally : son climat, ses consignes, son programme, ses têtes, son lot (§8.1). */
  _renderAllyBody(room, comfort, setback) {
    return b`
      ${room ? this._renderClimate(room) : A}
      ${renderSetpoints(this.hass, comfort, setback)}
      ${this._editing && this._schedCard ? this._schedCard : this._schedule ? renderReadGrid(this.hass, this._schedule) : b`<div class="hint">${t$1(this.hass, "schedule_unavailable")}</div>`}
      ${this.inPanel ? A : this._renderHeads(room)}
      ${renderJobBanner(this.hass, this._job)}
    `;
  }
  /** Quand le programme montré a été lu : l'heure de la page est celle des états. */
  _renderScheduleRead() {
    const when = formatReadAt(this._schedule?.read_at, language(this.hass));
    return when ? b`<div class="hint">${t$1(this.hass, "schedule_read", { when })}</div>` : A;
  }
  _title(room) {
    const areaId = this._config?.area_id;
    if (areaId) {
      const area = this.hass?.areas?.[areaId];
      return area ? area.name : t$1(this.hass, "unknown_area", { id: areaId });
    }
    if (room) {
      return room.name;
    }
    if (this._config?.room_id) {
      return t$1(this.hass, "unknown_room", { id: this._config.room_id });
    }
    return t$1(this.hass, "no_room");
  }
  _renderActions(room) {
    if (!this._isAdmin || !room) {
      return A;
    }
    return b`
      <div class="actions">
        ${roomNeedsRestore(room) ? b`<button
              class="btn ghost"
              @click=${this._restore}
              ?disabled=${this._busy}
              title=${t$1(this.hass, "restore_hint")}
            >
              ${ICON_RESTORE}<span>${t$1(this.hass, "restore_schedule")}</span>
            </button>` : A}
        ${!this._editing ? b`<button
              class="btn primary"
              @click=${this._toggleEdit}
              ?disabled=${this._sendingRoom !== null && this._sendingRoom === this._roomId}
              aria-expanded="false"
            >
              ${ICON_EDIT}<span>${t$1(this.hass, "edit_schedule")}</span>
            </button>` : A}
      </div>
    `;
  }
  _renderClimate(room) {
    const deg = (v2) => v2 === null || v2 === void 0 ? "—" : t$1(this.hass, "degree", { value: v2 });
    const canAdjust = this._isAdmin && Boolean(this.hass?.callService) && canAdjustSetpoint(room);
    if (this.inPanel && !canAdjust && !this._request) {
      return b``;
    }
    return b`
      <div class="climate">
        ${this.inPanel ? b`<span class="metric-label">${t$1(this.hass, "hist_setpoint")}</span>` : b`<div class="metric">
              <span class="big">${deg(room.temperature)}</span>
              <span class="metric-label"
                >${modeLabel(this.hass, room.mode)}${room.heating ? ` · ${t$1(this.hass, "room_calling")}` : room.valve_exercise ? ` · ${t$1(this.hass, "valve_exercise")}` : ""}</span
              >
            </div>`}
        <div class="setpoint">
          ${canAdjust ? b`<button
                class="step"
                @click=${() => this._adjust(-1)}
                ?disabled=${this._busy}
                aria-label=${t$1(this.hass, "cooler")}
                title=${t$1(this.hass, "cooler")}
              >
                ${ICON_MINUS}
              </button>` : A}
          <span class="target">${deg(room.setpoint)}</span>
          ${canAdjust ? b`<button
                class="step"
                @click=${() => this._adjust(1)}
                ?disabled=${this._busy}
                aria-label=${t$1(this.hass, "warmer")}
                title=${t$1(this.hass, "warmer")}
              >
                ${ICON_PLUS}
              </button>` : A}
        </div>
      </div>
      <div class="requested" role="status">
        ${this._request ? t$1(this.hass, "setpoint_requested", { value: deg(this._request.value) }) : A}
      </div>
    `;
  }
  _renderHeads(room) {
    const heads = room?.heads ?? [];
    return b`
      <div class="heads">
        <div class="heads-title">${t$1(this.hass, "heads_heading")}</div>
        ${heads.length === 0 ? b`<div class="hint">${t$1(this.hass, "heads_none")}</div>` : b`<div class="heads-list">${heads.map((head) => this._renderHead(head))}</div>`}
      </div>
    `;
  }
  /**
   * Capteurs de pièce de la zone (hors appareils de climates) : un seul, sa valeur ;
   * plusieurs, leur moyenne avec leur nombre et leur plage. Rien sans capteur.
   */
  _renderRoomSensors() {
    const areaId = this._config?.area_id;
    if (!this.hass || !areaId) {
      return A;
    }
    const s2 = roomSensors$1(this.hass, areaId);
    if (s2.temperature === null && s2.humidity === null) {
      return A;
    }
    const parts = [];
    if (s2.temperature !== null) {
      parts.push(t$1(this.hass, "degree", { value: s2.temperature }));
    }
    if (s2.humidity !== null) {
      parts.push(t$1(this.hass, "humidity", { value: s2.humidity }));
    }
    const n3 = Math.max(s2.temperature_count, s2.humidity_count);
    const caption = n3 <= 1 ? t$1(this.hass, "area_room_sensor") : s2.temperature_count > 1 && s2.temperature_min !== s2.temperature_max ? t$1(this.hass, "area_room_sensors_range", {
      n: n3,
      min: s2.temperature_min ?? "",
      max: s2.temperature_max ?? ""
    }) : t$1(this.hass, "area_room_sensors", { n: n3 });
    return b`
      <div class="room-sensor">
        ${ICON_THERMOMETER}
        <span class="room-sensor-value">${parts.join(" · ")}</span>
        <span class="room-sensor-label">${caption}</span>
      </div>
    `;
  }
  /** Climates de la zone hors pièce Ally de la carte (toutes intégrations). */
  _renderAreaClimates(room) {
    const hass = this.hass;
    const areaId = this._config?.area_id;
    const ids = hass && areaId ? climatesInArea(hass, areaId).filter((id) => id !== room?.climate_entity_id) : [];
    const views = ids.map((id) => hass ? climateView(hass, id) : null).filter((v2) => v2 !== null);
    if (views.length === 0 && room) {
      return b``;
    }
    return b`
      <div class="heads">
        <div class="heads-title">
          ${t$1(this.hass, room ? "area_other_climates" : "area_climates")}
        </div>
        ${views.length === 0 ? b`<div class="hint">${t$1(this.hass, "area_no_climate")}</div>` : b`<div class="heads-list">${views.map((v2) => this._renderClimateRow(v2))}</div>`}
      </div>
    `;
  }
  _renderClimateRow(view) {
    const deg = (v2) => v2 === null ? "—" : t$1(this.hass, "degree", { value: v2 });
    const canAdjust = this._canWriteForeign && Boolean(this.hass?.callService) && canAdjustClimate(view);
    const busy = this._busyClimate !== null;
    const down = canAdjust ? steppedClimateTarget(view, -1) : null;
    const up = canAdjust ? steppedClimateTarget(view, 1) : null;
    const x2 = view.extras;
    const external = x2.external_temperature;
    const shown = external ?? view.current;
    return b`
      <div class="climate-row">
        <div class="row-top">
          <span class="head-name">${view.name}</span>
          <span class="row-now">
            <span class="row-temp">${deg(shown)}</span>
            ${view.available && view.action ? b`<span class="row-action">${actionLabel(this.hass, view.action)}</span>` : A}
          </span>
        </div>
        ${external !== null ? b`<div class="row-note">
              ${t$1(this.hass, "head_external_note", {
      head: deg(view.current)
    })}
            </div>` : A}
        <div class="row-bottom">
          <span class="badges">
            ${renderBadge(
      view.available ? "ok" : "off",
      view.available ? ICON_WIFI : ICON_WIFI_OFF,
      t$1(this.hass, view.available ? "head_online" : "head_offline")
    )}
            ${x2.battery !== null || x2.low_battery ? renderBadge(
      x2.low_battery ? "warn" : "muted",
      ICON_BATTERY,
      x2.battery === null ? t$1(this.hass, "head_low_battery") : t$1(this.hass, x2.low_battery ? "head_low_battery" : "head_battery", {
        value: x2.battery
      })
    ) : A}
            ${x2.valve_opening !== null ? renderBadge(
      x2.valve_opening > 0 ? "ok" : "muted",
      ICON_VALVE,
      t$1(this.hass, "head_valve", { value: x2.valve_opening })
    ) : A}
            ${external !== null ? renderBadge(
      "ok",
      ICON_THERMOMETER,
      t$1(this.hass, "head_external_sensor", { value: deg(external) })
    ) : A}
            ${x2.window_open ? renderBadge("warn", ICON_WINDOW, t$1(this.hass, "head_window_open")) : A}
            ${x2.heat_required ? renderBadge("ok", ICON_FLAME, t$1(this.hass, "head_heat_required")) : A}
            ${x2.linkquality !== null ? renderBadge("muted", ICON_WIFI, t$1(this.hass, "head_linkquality", { value: x2.linkquality })) : A}
            ${view.ally ? renderBadge("muted", ICON_LOCK, t$1(this.hass, "area_ally_climate")) : A}
          </span>
          <span class="setpoint">
            ${canAdjust ? b`<button
                  class="step small"
                  @click=${() => this._adjustClimate(view.entity_id, -1)}
                  ?disabled=${busy || down === null}
                  aria-label=${t$1(this.hass, "cooler")}
                  title=${t$1(this.hass, "cooler")}
                >
                  ${ICON_MINUS}
                </button>` : A}
            <span class="row-target">${deg(view.target)}</span>
            ${canAdjust ? b`<button
                  class="step small"
                  @click=${() => this._adjustClimate(view.entity_id, 1)}
                  ?disabled=${busy || up === null}
                  aria-label=${t$1(this.hass, "warmer")}
                  title=${t$1(this.hass, "warmer")}
                >
                  ${ICON_PLUS}
                </button>` : A}
          </span>
        </div>
      </div>
    `;
  }
  _renderHead(head) {
    const low = isLowBattery(head);
    return b`
      <div class="head">
        <span class="head-name">${head.name}</span>
        <span class="badges">
          ${renderBadge(
      head.online ? "ok" : "off",
      head.online ? ICON_WIFI : ICON_WIFI_OFF,
      t$1(this.hass, head.online ? "head_online" : "head_offline")
    )}
          ${head.battery != null ? renderBadge(
      low ? "warn" : "muted",
      ICON_BATTERY,
      t$1(this.hass, low ? "head_low_battery" : "head_battery", { value: head.battery })
    ) : A}
          ${head.valve_opening != null ? renderBadge(
      head.valve_opening > 0 ? "ok" : "muted",
      ICON_VALVE,
      t$1(this.hass, "head_valve", { value: head.valve_opening })
    ) : A}
          ${head.window_open ? renderBadge("warn", ICON_WINDOW, t$1(this.hass, "head_window_open")) : A}
          ${windowBlind(head) ? renderBadge("muted", ICON_WINDOW, t$1(this.hass, "head_window_blind")) : A}
          ${head.child_lock ? renderBadge("muted", ICON_LOCK, t$1(this.hass, "head_child_lock")) : A}
          ${head.inconsistent ? renderBadge("warn", ICON_ALERT, t$1(this.hass, "head_inconsistent")) : A}
          ${head.mounting ? renderBadge("muted", ICON_WRENCH, t$1(this.hass, "head_mounting")) : A}
          ${(head.faults ?? []).map(
      (f2) => renderBadge("warn", ICON_ALERT, t$1(this.hass, "head_fault", { code: f2.code }))
    )}
        </span>
      </div>
    `;
  }
};
DanfossAllyRoomCard.styles = [cardSharedStyles, roomCardStyles];
__decorateClass$7([
  n2({ attribute: false })
], DanfossAllyRoomCard.prototype, "hass", 2);
__decorateClass$7([
  n2({ type: Boolean })
], DanfossAllyRoomCard.prototype, "inPanel", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_config", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_rooms", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_info", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_schedule", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_loaded", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_pending", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_refreshing", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_busy", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_requested", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_error", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_editing", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_job", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_busyClimate", 2);
__decorateClass$7([
  r$1()
], DanfossAllyRoomCard.prototype, "_sendingRoom", 2);
DanfossAllyRoomCard = __decorateClass$7([
  customElement("danfoss-ally-room-card")
], DanfossAllyRoomCard);
function showMenuButton(hass, narrow) {
  if (!hass || hass.kioskMode || hass.auth?.external?.config?.hasSidebar) {
    return false;
  }
  return narrow || hass.dockedSidebar === "always_hidden";
}
const PANEL_TABS = ["building", "balancing", "curve", "journal"];
function tabOf(view) {
  return view.view === "fleet" || view.view === "room" || view.view === "element" ? "building" : view.view;
}
function parsePath(path) {
  const parts = (path ?? "").split("/").filter((p2) => p2 !== "");
  try {
    const ids = parts.map((p2, i3) => i3 % 2 === 1 ? decodeURIComponent(p2) : p2);
    if (ids.length === 2 && (ids[0] === "room" || ids[0] === "history") && ids[1]) {
      return { view: "room", roomId: ids[1] };
    }
    if (ids.length === 1 && ids[0] === "balancing") {
      return { view: "balancing" };
    }
    if (ids.length === 1 && ids[0] === "heating-curve") {
      return { view: "curve" };
    }
    if (ids.length === 1 && ids[0] === "journal") {
      return { view: "journal" };
    }
    if (ids.length === 2 && ids[0] === "device" && ids[1]) {
      return { view: "element", deviceId: ids[1] };
    }
    if (ids.length === 4 && ids[0] === "room" && ids[2] === "device" && ids[1] && ids[3]) {
      return { view: "element", roomId: ids[1], deviceId: ids[3] };
    }
  } catch {
  }
  return { view: "fleet" };
}
const FLEET_PATH = "";
const BALANCING_PATH = "/balancing";
const CURVE_PATH = "/heating-curve";
const JOURNAL_PATH = "/journal";
function roomPath(roomId) {
  return `/room/${encodeURIComponent(roomId)}`;
}
function elementPath(deviceId, roomId) {
  const tail = `/device/${encodeURIComponent(deviceId)}`;
  return roomId ? `${roomPath(roomId)}${tail}` : tail;
}
function findRoom(overview, roomId) {
  for (const home of overview?.homes ?? []) {
    const room = home.rooms.find((r2) => r2.id === roomId);
    if (room) {
      return { home, room };
    }
  }
  return null;
}
function roomNeighbours(overview, roomId) {
  const rooms = overview.homes.flatMap((h2) => h2.rooms);
  const i3 = rooms.findIndex((r2) => r2.id === roomId);
  if (i3 < 0 || rooms.length < 2) {
    return null;
  }
  return {
    previous: rooms[(i3 + rooms.length - 1) % rooms.length],
    next: rooms[(i3 + 1) % rooms.length]
  };
}
function isSingleHead(room) {
  return room.kind === "single_head";
}
function isHealthy(room) {
  return room.offline === 0 && room.low_battery === 0 && room.faults === 0 && !room.window_open;
}
function roomDemand(room) {
  return room.heating ? "room_calling" : room.valve_exercise ? "valve_exercise" : null;
}
function offlineSensors(home, room) {
  return roomSensors(home, room.id).filter((s2) => !s2.online).length;
}
function offlineCount(overview) {
  return overview.offline?.length ?? overview.totals.offline;
}
function troubles(overview) {
  return [
    ...(overview.offline ?? []).map((device) => ({
      kind: "offline",
      name: device.name,
      path: elementPath(device.device_id),
      device
    })),
    ...overview.homes.flatMap(
      (home) => home.rooms.filter((room) => room.faults > 0).map((room) => ({
        kind: "faults",
        name: room.name,
        path: roomPath(room.id),
        home: home.name,
        count: room.faults
      }))
    )
  ];
}
function norm$1(name) {
  return (name ?? "").normalize("NFD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}
function headNameHint(room) {
  if (!isSingleHead(room) || room.name_source === "head" || !room.head_name) {
    return null;
  }
  return norm$1(room.head_name) === norm$1(room.name) ? null : room.head_name;
}
function singleHeadText(hass, room) {
  if (room.name_source === "head") {
    const app = room.app_room_name;
    if (app === void 0) {
      return t$1(hass, "room_named_after_head");
    }
    if (app !== null && norm$1(app) !== norm$1(room.name)) {
      return t$1(hass, "room_app_name", { name: app });
    }
  }
  return t$1(hass, "room_single_head");
}
function climateLine(hass, room) {
  const degrees = (value) => `${numberText(hass, value)} °C`;
  const temp = room.temperature ?? null;
  const setpoint = room.setpoint ?? null;
  if (temp === null && setpoint === null) {
    return null;
  }
  const left = temp === null ? "–" : degrees(temp);
  return setpoint === null ? left : `${left} → ${degrees(setpoint)}`;
}
function renderStat(value, label, kind) {
  return b`
    <div class="stat ${kind}">
      <span class="stat-value">${value}</span>
      <span class="stat-label">${label}</span>
    </div>
  `;
}
const TROUBLES_SHOWN = 8;
function renderTroubles(hass, nav, overview) {
  const items = troubles(overview);
  if (items.length === 0) {
    return A;
  }
  const several = overview.homes.length > 1;
  const line = (item) => b`
    <li>
      <a href=${nav.href(item.path)} @click=${(ev) => nav.navigate(item.path, ev)}
        >${item.name}</a
      >
      <span>${troubleText(hass, item, several)}</span>
    </li>
  `;
  const rest = items.slice(TROUBLES_SHOWN);
  return b`
    <section class="troubles" aria-labelledby="troubles-title">
      <h2 id="troubles-title">${t$1(hass, "troubles_title", { n: items.length })}</h2>
      <ul>
        ${items.slice(0, TROUBLES_SHOWN).map(line)}
      </ul>
      ${rest.length > 0 ? b`<details>
            <summary>${t$1(hass, "troubles_more", { n: rest.length })}</summary>
            <ul>
              ${rest.map(line)}
            </ul>
          </details>` : A}
    </section>
  `;
}
function troubleText(hass, item, severalHomes) {
  if (item.kind === "faults") {
    const text = t$1(hass, "trouble_heads_faults", { n: item.count });
    return severalHomes ? `${text} · ${item.home}` : text;
  }
  const { kind, room, home, since, since_exact } = item.device;
  const date = formatDayTime(since, language(hass));
  const state = [
    t$1(hass, `trouble_${kind}`),
    date === null ? "" : t$1(hass, since_exact ? "trouble_since" : "trouble_since_least", { date })
  ].filter(Boolean).join(" ");
  const place = [room !== item.name ? room : null, severalHomes ? home : null];
  const line = [state, ...place].filter(Boolean).join(" · ");
  return kind === "relay" ? `${line}. ${t$1(hass, "trouble_relay_effect")}` : line;
}
function homeHolidayLabel(hass, home) {
  const count = home.holiday_rooms ?? null;
  const label = count !== null && count < home.rooms.length ? t$1(hass, "holiday_some", { n: `${count}/${home.rooms.length}` }) : t$1(hass, "holiday_active");
  const date = formatDayTime(home.holiday_end, language(hass));
  return date === null ? label : `${label} ${t$1(hass, "holiday_until", { date })}`;
}
function renderHome(hass, nav, home) {
  const onlineGw = home.gateways.filter((g2) => g2.online).length;
  return b`
    <section class="home">
      <div class="home-head">
        <h2>${home.name}</h2>
        <span class="tags">
          ${home.holiday_active ? b`<span class="tag holiday">${homeHolidayLabel(hass, home)}</span>` : A}
          ${home.gateways.length > 0 ? b`<span class="tag ${onlineGw === home.gateways.length ? "" : "warn"}">
                ${t$1(hass, "gateway_online", {
    n: `${onlineGw}/${home.gateways.length}`
  })}
              </span>` : A}
        </span>
      </div>
      <div class="rooms">${home.rooms.map((room) => renderRoomTile(hass, nav, room, offlineSensors(home, room)))}</div>
      ${home.relays.length > 0 ? b`<div class="relays">${home.relays.map((relay) => renderRelayTile(hass, nav, relay))}</div>` : A}
      ${home.gateways.length > 0 ? b`<div class="relays">
            ${home.gateways.map(
    (gw) => renderChip(
      nav,
      gw.device_id,
      gw.online ? "on-ok" : "offline",
      gw.name,
      t$1(hass, gw.online ? "head_online" : "head_offline"),
      !gw.online
    )
  )}
          </div>` : A}
      ${unplacedSensors(home).length > 0 ? b`<div class="relays">
            ${unplacedSensors(home).map(
    (sensor) => renderChip(
      nav,
      sensor.device_id,
      sensor.online ? "on-ok" : "offline",
      sensor.name,
      sensor.online && sensor.temperature !== null ? t$1(hass, "el_temperature", { value: roundedReading(hass, sensor.temperature) }) : t$1(hass, sensor.online ? "head_online" : "head_offline"),
      !sensor.online,
      t$1(hass, "el_kind_sensor")
    )
  )}
          </div>` : A}
    </section>
  `;
}
function renderRoomTile(hass, nav, room, sensorsOffline = 0) {
  const healthy = isHealthy(room) && sensorsOffline === 0;
  const single = isSingleHead(room);
  const hint = headNameHint(room);
  const climate = climateLine(hass, room);
  const title = hint ? `${room.name} — ${hint}` : room.name;
  const kind = single ? singleHeadText(hass, room) : "";
  const path = roomPath(room.id);
  return b`
    <a
      class="room link ${healthy ? "ok" : "attn"} ${single ? "single" : ""}"
      href=${nav.href(path)}
      @click=${(ev) => nav.navigate(path, ev)}
    >
      <div class="room-top">
        <span class="room-name" title=${title}>${room.name}</span>
        <span class="heads-count">${room.head_count}×</span>
      </div>
      ${hint ? b`<div class="room-sub" title=${hint}>${hint}</div>` : A}
      ${single ? b`<div class="room-sub kind" title=${kind}>${kind}</div>` : A}
      ${climate ? b`<div class="room-climate">${climate}</div>` : A}
      ${renderRoomFlags(hass, room, sensorsOffline)}
    </a>
  `;
}
function renderRoomFlags(hass, room, sensorsOffline = 0) {
  const demand = roomDemand(room);
  return b`
    <div class="flags">
      ${demand ? b`<span class="flag ${demand === "room_calling" ? "hot" : ""}">${t$1(hass, demand)}</span>` : A}
      ${room.window_open ? b`<span class="flag warn">${t$1(hass, "room_window")}</span>` : A}
      ${room.offline ? b`<span class="flag warn">${t$1(hass, "room_offline_n", { n: room.offline })}</span>` : A}
      ${room.low_battery ? b`<span class="flag warn">${t$1(hass, "room_low_battery_n", { n: room.low_battery })}</span>` : A}
      ${room.faults ? b`<span class="flag bad">${t$1(hass, "room_faults_n", { n: room.faults })}</span>` : A}
      ${sensorsOffline ? b`<span class="flag warn">${t$1(hass, "room_sensor_offline")}</span>` : A}
      ${isHealthy(room) && sensorsOffline === 0 ? b`<span class="flag ok">${t$1(hass, "room_ok")}</span>` : A}
    </div>
  `;
}
function renderChip(nav, deviceId, dot, name, stateLabel, offline, extra = null) {
  const path = elementPath(deviceId);
  return b`
    <a
      class="relay chip ${offline ? "relay-offline" : ""}"
      href=${nav.href(path)}
      @click=${(ev) => nav.navigate(path, ev)}
    >
      <span class="relay-dot ${dot}"></span>
      <span class="relay-name">${name}</span>
      <span class="relay-state">${stateLabel}</span>
      ${extra ? b`<span class="relay-rooms">${extra}</span>` : A}
    </a>
  `;
}
function renderOtherAreas(hass, rooms) {
  const areas = hass ? areasWithClimates(hass, true, roomHeadDevices(hass, rooms)) : [];
  return b`
    <section class="home other-areas">
      <div class="home-head">
        <h2>${t$1(hass, "panel_other_areas")}</h2>
      </div>
      <div class="room-sub wrap">${t$1(hass, "panel_other_areas_hint")}</div>
      ${areas.length === 0 ? b`<div class="unavailable">${t$1(hass, "panel_no_other_areas")}</div>` : b`<div class="rooms">${areas.map((area) => renderArea(hass, area))}</div>`}
    </section>
  `;
}
function renderArea(hass, area) {
  const sum = areaSummary(hass, area.entity_ids);
  const line = areaClimateLine(hass, sum);
  const healthy = sum.offline === 0 && sum.low_battery === 0 && sum.window_open === 0;
  return b`
    <div class="room ${healthy ? "ok" : "attn"}">
      <div class="room-top">
        <span class="room-name" title=${area.name}>${area.name}</span>
        <span class="heads-count">${sum.count}×</span>
      </div>
      ${line ? b`<div class="room-climate">${line}</div>` : A}
      <div class="flags">
        ${sum.heating ? b`<span class="flag hot">${t$1(hass, "area_heating_n", { n: sum.heating })}</span>` : A}
        ${sum.window_open ? b`<span class="flag warn">${t$1(hass, "room_window")}</span>` : A}
        ${sum.offline ? b`<span class="flag warn">${t$1(hass, "room_offline_n", { n: sum.offline })}</span>` : A}
        ${sum.low_battery ? b`<span class="flag warn">${t$1(hass, "room_low_battery_n", { n: sum.low_battery })}</span>` : A}
        ${healthy ? b`<span class="flag ok">${t$1(hass, "room_ok")}</span>` : A}
      </div>
    </div>
  `;
}
function renderRelayTile(hass, nav, relay) {
  const offline = relay.online === false;
  const on = !offline && relay.on === true;
  const state = offline ? "offline" : on ? "on" : "off";
  const label = offline ? "relay_offline" : on ? "relay_on" : "relay_off";
  return renderChip(
    nav,
    relay.device_id,
    state,
    relay.name,
    t$1(hass, label),
    offline,
    relay.linked_rooms === null ? null : t$1(hass, "rooms_linked", { n: relay.linked_rooms })
  );
}
const panelStyles = i$4`
  :host {
    display: block;
    background: var(--primary-background-color, #f2f3f5);
    min-height: 100%;
  }
  .toolbar {
    position: sticky;
    top: 0;
    z-index: 4;
    display: flex;
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    min-height: calc(var(--header-height, 56px) + var(--safe-area-inset-top, 0px));
    padding: var(--safe-area-inset-top, 0px) 12px 0 4px;
    background: var(--app-header-background-color, var(--primary-color, #03a9f4));
    color: var(--app-header-text-color, var(--text-primary-color, #fff));
    border-bottom: var(--app-header-border-bottom, none);
  }
  .toolbar h1 {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    color: inherit;
    font-size: 1.25rem;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .menu {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  .menu:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -4px;
  }
  .toolbar + .page .bar {
    margin-bottom: 16px;
  }
  .page {
    max-width: 1100px;
    margin: 0 auto;
    padding: 16px;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  h1 {
    font-size: 1.4rem;
    font-weight: 500;
    color: var(--primary-text-color);
    margin: 8px 0 16px;
  }
  .refresh {
    cursor: pointer;
    border: 1px solid var(--divider-color, #e0e0e0);
    border-radius: 16px;
    padding: 6px 14px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    font: inherit;
    font-size: max(12px, 0.85rem);
  }
  .tabs {
    display: flex;
    gap: 4px;
    margin: 0 0 16px;
    overflow-x: auto;
    border-bottom: 1px solid var(--divider-color, #e0e0e0);
  }
  .tab {
    flex: none;
    padding: 12px 16px;
    border-bottom: 2px solid transparent;
    color: var(--secondary-text-color);
    text-decoration: none;
    white-space: nowrap;
  }
  @media (max-width: 480px) {
    .tabs {
      gap: 2px;
    }
    .tab {
      padding: 12px 5px;
      font-size: 0.9rem;
    }
  }
  .tab[aria-current="page"] {
    border-bottom-color: var(--primary-color, #03a9f4);
    color: var(--primary-text-color);
    font-weight: 500;
  }
  .tab:focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
    outline-offset: -2px;
  }
  .bar-actions {
    display: inline-flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .toggle.on {
    background: var(--primary-text-color);
    border-color: var(--primary-text-color);
    color: var(--card-background-color, #fff);
  }
  .room-sub.wrap {
    white-space: normal;
    margin: -4px 0 10px;
  }
  .refresh:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .read-at {
    margin: 0 0 12px;
    color: var(--secondary-text-color);
    font-size: max(12px, 0.8rem);
  }
  .read-at span {
    display: block;
  }
  .read-at.failed {
    padding: 8px 12px;
    border-left: 4px solid var(--warning-color, #ffa600);
    border-radius: 8px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
  }
  .unavailable {
    color: var(--secondary-text-color);
    padding: 24px 0;
  }
  .totals {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    gap: 10px;
    margin-bottom: 20px;
  }
  .stat {
    border-left: 4px solid transparent;
    background: var(--card-background-color, #fff);
    border-radius: 12px;
    padding: 12px 14px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .stat-value {
    font-size: 1.6rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
  }
  .stat-label {
    font-size: max(12px, 0.78rem);
    color: var(--secondary-text-color);
  }
  .stat.warn {
    border-left-color: var(--warning-color, #ffa600);
  }
  .stat.bad {
    border-left-color: var(--error-color, #c62828);
  }
  .stat.hot {
    border-left-color: var(--danfoss-comfort-color, #ff8a33);
  }
  .home {
    background: var(--card-background-color, #fff);
    border-radius: 12px;
    padding: 14px 16px;
    margin-bottom: 16px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  }
  .home-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 1.1rem;
    font-weight: 500;
    color: var(--primary-text-color);
    margin: 0 0 10px;
  }
  .tags {
    display: inline-flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .home-head .tags {
    margin-bottom: 10px;
  }
  .tag {
    border: 1px solid transparent;
    font-size: max(12px, 0.72rem);
    padding: 2px 8px;
    border-radius: 10px;
    background: var(--secondary-background-color, #eee);
    color: var(--primary-text-color);
  }
  .tag.holiday {
    border-color: var(--info-color, #039be5);
    background: color-mix(in srgb, var(--info-color, #039be5) 22%, var(--card-background-color, #fff));
  }
  .tag.warn {
    border-color: var(--warning-color, #ffa600);
    background: color-mix(in srgb, var(--warning-color, #ffa600) 22%, var(--card-background-color, #fff));
  }
  .rooms {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 8px;
  }
  .room {
    border: 1px solid var(--divider-color, #e8e8e8);
    border-radius: 10px;
    padding: 8px 10px;
  }
  .room.attn {
    border-color: var(--warning-color, #ffa600);
  }
  a.room.link {
    display: block;
    text-decoration: none;
    color: inherit;
    cursor: pointer;
    transition: box-shadow 0.12s ease;
  }
  a.room.link:hover {
    box-shadow: 0 1px 6px rgba(0, 0, 0, 0.18);
  }
  a.relay.chip {
    text-decoration: none;
    border: 1px solid var(--divider-color, #e8e8e8);
    border-radius: 14px;
    padding: 3px 10px;
    cursor: pointer;
  }
  a.relay.chip:hover {
    box-shadow: 0 1px 6px rgba(0, 0, 0, 0.18);
  }
  .relay-dot.on-ok {
    background: var(--success-color, #2e7d32);
  }
  .ent-list {
    display: flex;
    flex-direction: column;
  }
  .ent-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    padding: 9px 4px;
    border: 0;
    border-top: 1px solid var(--divider-color, #eee);
    background: none;
    color: var(--primary-text-color);
    font: inherit;
    font-size: 0.9rem;
    text-align: left;
    cursor: pointer;
  }
  .ent-row:first-child {
    border-top: 0;
  }
  .ent-row:hover {
    background: var(--secondary-background-color, #f5f5f5);
  }
  .ent-state {
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color);
    text-align: right;
  }
  .ent-off .ent-state {
    color: var(--primary-text-color);
    font-style: italic;
  }
  a.room.link:focus-visible,
  a.relay.chip:focus-visible,
  .troubles a:focus-visible,
  .troubles summary:focus-visible,
  .ent-row:focus-visible,
  .crumb-link:focus-visible,
  .room-picker select:focus-visible,
  .room-step:focus-visible,
  .entities > summary:focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
    outline-offset: 2px;
  }
  .crumbs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin: 0 0 12px;
    font-size: 0.9rem;
    color: var(--secondary-text-color);
  }
  .crumb-link {
    color: var(--primary-text-color);
    text-decoration: underline;
  }
  .crumb[aria-current="page"] {
    color: var(--primary-text-color);
    font-weight: 500;
  }
  .room-page h2 {
    margin-bottom: 4px;
  }
  .room-sub.note {
    margin: 10px 0 0;
  }
  .room-now {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 12px;
  }
  .room-now .room-climate {
    margin: 0;
    font-size: 1.5rem;
  }
  .room-now .room-sub {
    font-size: 0.9rem;
  }
  .room-card-slot,
  danfoss-ally-room-history {
    display: block;
    margin-bottom: 16px;
  }
  .room-picker {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }
  .room-picker select,
  .room-step {
    box-sizing: border-box;
    min-height: 36px;
    border: 1px solid var(--divider-color, #e0e0e0);
    border-radius: 8px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    font: inherit;
  }
  .room-picker select {
    flex: 0 1 auto;
    min-width: 0;
    padding: 4px 8px;
    font-weight: 500;
  }
  .room-step {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    min-width: 36px;
    text-decoration: none;
  }
  .entities > summary {
    padding: 8px 0;
    color: var(--primary-text-color);
    font-size: 1.1rem;
    font-weight: 500;
    cursor: pointer;
  }
  .entities > .room-sub {
    margin: 0 0 10px;
  }
  @media (prefers-reduced-motion: reduce) {
    a.room.link {
      transition: none;
    }
  }
  .room-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .room-name {
    font-size: 0.9rem;
    font-weight: 500;
    color: var(--primary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .room.single {
    border-style: dashed;
  }
  .room-sub {
    font-size: max(12px, 0.72rem);
    color: var(--secondary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .room-sub.kind {
    white-space: normal;
    font-style: italic;
  }
  .room-climate {
    font-size: max(12px, 0.8rem);
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
    margin-top: 2px;
  }
  .heads-count {
    font-size: max(12px, 0.75rem);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }
  .flags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 6px;
  }
  .flag {
    border: 1px solid transparent;
    font-size: max(12px, 0.68rem);
    padding: 1px 7px;
    border-radius: 9px;
    background: var(--secondary-background-color, #eee);
    color: var(--primary-text-color);
  }
  .flag.ok {
    border-color: var(--success-color, #43a047);
    background: color-mix(in srgb, var(--success-color, #43a047) 22%, var(--card-background-color, #fff));
  }
  .flag.warn {
    border-color: var(--warning-color, #ffa600);
    background: color-mix(in srgb, var(--warning-color, #ffa600) 22%, var(--card-background-color, #fff));
  }
  .flag.bad {
    border-color: var(--error-color, #db4437);
    background: color-mix(in srgb, var(--error-color, #db4437) 22%, var(--card-background-color, #fff));
  }
  .flag.hot {
    border-color: var(--danfoss-comfort-color, #ff8a33);
    background: color-mix(in srgb, var(--danfoss-comfort-color, #ff8a33) 22%, var(--card-background-color, #fff));
  }
  .troubles {
    margin-bottom: 16px;
    padding: 12px 16px;
    border-radius: var(--ha-card-border-radius, 12px);
    border-left: 4px solid var(--error-color, #c62828);
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
  }
  .troubles h2 {
    margin: 0 0 4px;
    font-size: 1rem;
    font-weight: 600;
  }
  .troubles ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .troubles li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 10px;
    font-size: 0.9rem;
  }
  .troubles a {
    display: inline-flex;
    align-items: center;
    min-height: 32px;
    font-weight: 500;
    color: inherit;
    text-decoration: underline;
  }
  .troubles summary {
    padding: 8px 0;
    font-size: 0.9rem;
    cursor: pointer;
  }
  .relays {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid var(--divider-color, #eee);
  }
  .relay {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: max(12px, 0.82rem);
    color: var(--primary-text-color);
  }
  .relay-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .relay-dot.on {
    background: var(--danfoss-comfort-color, #ff8a33);
  }
  .relay-dot.off {
    background: var(--disabled-text-color, #9e9e9e);
  }
  .relay-dot.offline {
    background: transparent;
    border: 2px solid var(--warning-color, #ffa600);
    box-sizing: border-box;
  }
  .relay-offline .relay-state {
    font-weight: 600;
  }
  .relay-warning,
  .relay-note {
    margin: 8px 0;
    padding: 8px 12px;
    border-radius: 8px;
    border-left: 4px solid var(--warning-color, #ffa600);
    background: var(--secondary-background-color, rgba(255, 166, 0, 0.08));
  }
  .relay-note {
    border-left-color: var(--error-color, #db4437);
  }
  .relay-room-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .relay-room {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 6px 0;
    border-bottom: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
  }
  .relay-room-name {
    flex: 1 1 160px;
    min-width: 0;
  }
  .relay-room-action {
    font: inherit;
    padding: 4px 12px;
    border-radius: 16px;
    border: 1px solid var(--primary-text-color);
    color: var(--primary-text-color);
    background: transparent;
    cursor: pointer;
  }
  .relay-room-action:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .sensor-room-pick {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-top: 8px;
  }
  .sensor-room-pick select {
    font: inherit;
    padding: 4px 8px;
    max-width: 100%;
  }
  .relay-rooms {
    color: var(--secondary-text-color);
    font-size: max(12px, 0.78rem);
  }
  .foot {
    color: var(--secondary-text-color);
    font-size: max(12px, 0.75rem);
    text-align: right;
    margin-top: 12px;
  }
  /* Au doigt : 44 px de haut pour tout ce qui se touche. */
  @media (max-width: 600px), (pointer: coarse) {
    .refresh,
    .tab,
    .ent-row,
    .relay-room-action,
    .sensor-room-pick select,
    .room-picker select,
    .room-step,
    a.relay.chip {
      box-sizing: border-box;
      min-height: 44px;
    }
    .room-step {
      min-width: 44px;
    }
    .entities > summary {
      padding: 12px 0;
    }
    .refresh,
    a.relay.chip {
      border-radius: 22px;
    }
    .troubles a,
    .crumb-link {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
    .troubles summary {
      padding: 12px 0;
    }
  }
`;
const SETTLE_MS = 2e3;
const MIN_GAP_MS = 1e4;
const PERIOD_MS = 12e4;
const RETRY_MS = 3e4;
const TIMEOUT_MS = 3e4;
const hidden = () => globalThis.document?.visibilityState === "hidden";
class LiveReader {
  /**
   * `fetch` : une lecture. `apply` : reçoit son résultat (`null` : échec ou délai dépassé) et
   * dit si elle a réussi.
   */
  constructor(_fetch, _apply) {
    this._fetch = _fetch;
    this._apply = _apply;
    this._started = false;
    this._timer = null;
    this._dueAt = Infinity;
    this._running = null;
    this._next = null;
    this._changed = false;
    this._lastStart = -Infinity;
    this._onVisibility = () => {
      if (hidden()) {
        this._clear();
      } else {
        void this.read();
      }
    };
  }
  /** Lit tout de suite, puis relit seul jusqu'à `stop()`. */
  start() {
    if (this._started) {
      return;
    }
    this._started = true;
    globalThis.document?.addEventListener?.("visibilitychange", this._onVisibility);
    void this.read();
  }
  stop() {
    this._started = false;
    globalThis.document?.removeEventListener?.("visibilitychange", this._onVisibility);
    this._clear();
  }
  /** Un état suivi a changé : relire bientôt, une seule fois pour toute la rafale. */
  changed() {
    if (this._running) {
      this._changed = true;
      return;
    }
    this._arm(this._soon());
  }
  /** Relit maintenant ; pendant une lecture, en enchaîne une autre (une seule, partagée). */
  read() {
    if (this._running) {
      this._next ??= this._running.then(() => {
        this._next = null;
        return this._run();
      });
      return this._next;
    }
    return this._run();
  }
  _run() {
    this._clear();
    this._changed = false;
    this._lastStart = Date.now();
    this._running = this._once().then((ok) => {
      this._running = null;
      this._arm(this._changed ? this._soon() : ok ? PERIOD_MS : RETRY_MS);
      return ok;
    });
    return this._running;
  }
  async _once() {
    let timer;
    const lost = new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), TIMEOUT_MS);
    });
    const result = await Promise.race([this._fetch().catch(() => null), lost]);
    clearTimeout(timer);
    return this._apply(result);
  }
  _soon() {
    return Math.max(SETTLE_MS, this._lastStart + MIN_GAP_MS - Date.now());
  }
  /** Programme une lecture dans `delay` ms ; garde celle déjà prévue si elle vient plus tôt. */
  _arm(delay) {
    const dueAt = Date.now() + delay;
    if (!this._started || hidden() || dueAt >= this._dueAt) {
      return;
    }
    this._clear();
    this._dueAt = dueAt;
    this._timer = setTimeout(() => void this.read(), delay);
  }
  _clear() {
    if (this._timer !== null) {
      clearTimeout(this._timer);
    }
    this._timer = null;
    this._dueAt = Infinity;
  }
}
const FIRST_CASES = 5;
const NOT_KNOWN = { reading: "unknown", favoured: null, short: null, doubts: [] };
const same = (a2, b2) => a2.length === b2.length && a2.every((v2, i3) => v2 === b2[i3]);
function currentChoice(all, picked) {
  if (picked && picked.every((i3) => i3 < all.rooms.length)) {
    return picked;
  }
  return all.to_look_at[0] ?? null;
}
function isPicked(a2, b2) {
  return b2 !== null && same(a2, b2);
}
function placesOf(analysis) {
  return (analysis.comparisons?.rooms ?? []).map((place, i3) => ({
    ...place,
    name: place.name ?? analysis.circuit.rooms[i3]?.name ?? "?",
    head_ids: place.head_ids ?? analysis.circuit.rooms[i3]?.head_ids ?? []
  }));
}
function divisionKey(analysis) {
  return JSON.stringify([
    analysis.circuit.rooms.map((r2) => r2.target.id),
    placesOf(analysis).map((p2) => [p2.volume ?? null, p2.head_ids])
  ]);
}
function hasSeveral(analysis, place) {
  return (placesOf(analysis)[place]?.head_ids.length ?? 0) > 1;
}
function roomNames(analysis, homeOf = () => void 0, rest = (name) => name) {
  const { rooms } = analysis.circuit;
  return placesOf(analysis).map((place) => {
    const room = rooms.find((r2) => r2.target.id === place.target?.id);
    if (!room) {
      return place.name;
    }
    const twin = rooms.some((other) => other !== room && other.name === room.name);
    const home = twin ? homeOf(room.target.id) : void 0;
    const name = home ? `${room.name} (${home})` : room.name;
    return place.head_ids.length < room.head_ids.length ? rest(name) : name;
  });
}
function choiceOf(analysis, volume) {
  const all = placesOf(analysis);
  const at = all.findIndex((p2) => p2.volume === volume);
  if (at < 0) {
    return null;
  }
  if (all[at].head_ids.length > 1) {
    return [at];
  }
  const room = analysis.heads.find((h2) => h2.head_id === all[at].head_ids[0])?.target.id;
  const rest = all.findIndex((p2) => p2.target?.id === room);
  return rest < 0 ? null : [rest, at];
}
function compared(analysis) {
  const judged = new Set(analysis.comparisons?.rooms.flatMap((r2) => r2.judged_heads));
  const heated = analysis.heads.filter((h2) => h2.reading !== "not_heated");
  return { judged: judged.size, missing: heated.filter((h2) => !judged.has(h2.head_id)).length };
}
const mean = (row, key) => {
  const found = row.parts.flatMap((p2) => p2?.[key] ?? []);
  return found.length > 0 ? found.reduce((sum, v2) => sum + v2, 0) / found.length : null;
};
function sortRows(rows, hottestFirst, { favoured, short }) {
  const key = hottestFirst ? "head_temperature" : "valve_mean";
  const place = (row) => {
    if (favoured !== null && row.id === String(favoured)) {
      return -Infinity;
    }
    if (short !== null && row.id === String(short)) {
      return Number.MAX_VALUE;
    }
    const value = mean(row, key);
    return value === null ? Infinity : hottestFirst ? -value : value;
  };
  return rows.map((row) => ({ row, at: place(row) })).sort(
    (a2, b2) => (a2.at === b2.at ? 0 : a2.at - b2.at) || a2.row.name.localeCompare(b2.row.name, void 0, { numeric: true })
  ).map(({ row }) => row);
}
function readCase(analysis, choice, names = roomNames(analysis)) {
  const all = analysis.comparisons;
  if (choice.length === 1) {
    const room = all.rooms[choice[0]];
    const ids = new Set(placesOf(analysis)[choice[0]].head_ids);
    const heads = analysis.heads.filter((h2) => ids.has(h2.head_id));
    const nameOf22 = (id) => heads.find((h2) => h2.head_id === id)?.name ?? null;
    const judged = heads.filter((h2) => room.judged_heads.includes(h2.head_id));
    const byHeadTemperature2 = judged.length > 1 && judged.some((h2) => h2.temperature_source === "room_sensor");
    return {
      choice,
      result: room,
      rows: sortRows(
        heads.map((h2) => ({
          id: h2.head_id,
          name: h2.name,
          setpoint: h2.setpoint,
          parts: h2.parts ?? [null, null]
        })),
        byHeadTemperature2,
        room
      ),
      favoured: nameOf22(room.favoured),
      short: nameOf22(room.short),
      byHeadTemperature: byHeadTemperature2,
      noteHead: room.reading === "uneven" ? room.favoured : null,
      severalRooms: new Set(heads.map((h2) => h2.target.id)).size > 1,
      severalToGive: false
    };
  }
  const [low, high] = [Math.min(...choice), Math.max(...choice)];
  const pair = all.pairs.find((p2) => p2.rooms[0] === low && p2.rooms[1] === high) ?? NOT_KNOWN;
  const nameOf2 = (i3) => typeof i3 === "number" ? names[i3] ?? null : null;
  const giver = pair.reading === "uneven" && typeof pair.favoured === "number" ? placesOf(analysis)[pair.favoured].head_ids : [];
  const byHeadTemperature = "by_head" in pair && pair.by_head === true;
  return {
    choice,
    result: pair,
    rows: sortRows(
      choice.map((i3) => ({
        id: String(i3),
        name: names[i3] ?? "?",
        setpoint: all.rooms[i3].setpoint,
        parts: all.rooms[i3].parts
      })),
      byHeadTemperature,
      pair
    ),
    favoured: nameOf2(pair.favoured),
    short: nameOf2(pair.short),
    byHeadTemperature,
    severalRooms: true,
    noteHead: giver.length === 1 ? giver[0] : null,
    severalToGive: giver.length > 1
  };
}
function mayAdjust({ result }) {
  return verdictTone(result) === "alert";
}
function knowsVolumes(all) {
  return all.rooms.some((room) => room.volume !== void 0);
}
function comparisonFields(analysis, { choice, result }, names) {
  if (!analysis.comparisons || !knowsVolumes(analysis.comparisons)) {
    return void 0;
  }
  const all = placesOf(analysis);
  const { favoured, short } = result;
  const named = favoured !== null && short !== null;
  const order = choice.length === 2 && named ? [Number(favoured), Number(short)] : choice;
  return {
    places: order.map((i3) => ({ name: names[i3] ?? "?", heads: all[i3].head_ids })),
    ...choice.length === 1 && named ? { pair: [String(favoured), String(short)] } : {}
  };
}
const VERDICT = {
  uneven: "heat_cmp_uneven",
  no_spare: "heat_cmp_no_spare",
  short_alike: "heat_cmp_short_alike",
  harmless: "heat_cmp_harmless",
  even: "heat_cmp_even",
  all_open: "heat_cmp_all_open",
  not_confirmed: "heat_cmp_not_confirmed",
  setpoints_differ: "heat_cmp_setpoints",
  unknown: "heat_cmp_unknown"
};
const VERDICT_SENSOR = {
  uneven: "heat_cmp_uneven_sensor",
  no_spare: "heat_cmp_no_spare_sensor",
  harmless: "heat_cmp_harmless_sensor"
};
function verdictText(c2) {
  const sensor = c2.byHeadTemperature ? VERDICT_SENSOR[c2.result.reading] : void 0;
  if (sensor) {
    return sensor;
  }
  return VERDICT[c2.result.reading] ?? "heat_cmp_unknown";
}
function verdictTone({ reading, doubts }) {
  if (reading === "uneven" || reading === "no_spare" || reading === "short_alike") {
    return "alert";
  }
  return (reading === "even" || reading === "harmless") && doubts.length === 0 ? "fine" : "";
}
const DOUBT = {
  very_cold: "heat_cmp_doubt_cold",
  mixed_sources: "heat_cmp_doubt_sources",
  suspect_temperature: "heat_cmp_doubt_head"
};
function steps(c2) {
  const { reading, doubts } = c2.result;
  const first = doubts.flatMap((d2) => DOUBT[d2] ?? []);
  if (reading === "short_alike") {
    return [...first, "heat_cmp_step_check_all", "heat_cmp_step_elsewhere"];
  }
  if (reading !== "uneven" && reading !== "no_spare") {
    return first;
  }
  if (reading === "no_spare") {
    return [...first, "heat_cmp_step_check", "heat_cmp_step_elsewhere"];
  }
  return [
    ...first,
    "heat_cmp_step_check",
    "heat_cmp_step_touch",
    ...c2.severalRooms ? ["heat_cmp_step_pipes"] : [],
    c2.severalToGive ? "heat_cmp_step_throttle_room" : "heat_cmp_step_throttle",
    "heat_cmp_step_wait"
  ];
}
const HEAD_GROUPS = ["net", "sometimes", "late", "check", "ample", "normal", "off", "unknown"];
const GROUP_OF = {
  short_net: "net",
  short_sometimes: "sometimes",
  catching_up: "late",
  always_open: "check",
  closed_setpoint_unknown: "check",
  well_served: "ample",
  normal: "normal",
  not_heated: "off",
  unknown: "unknown"
};
function groupOf(head) {
  return GROUP_OF[head.reading] ?? "unknown";
}
function isShort(head) {
  const group = groupOf(head);
  return group === "net" || group === "sometimes";
}
function measured(head) {
  return head.gap !== null && groupOf(head) !== "unknown" && head.confidence.level !== "none" && !head.confidence.reasons.includes("suspect_temperature");
}
function missingOf(head) {
  return isShort(head) && measured(head) ? Math.max(0, -head.gap) : null;
}
function rankOf(head) {
  if (isShort(head)) {
    return 0;
  }
  const group = HEAD_GROUPS.indexOf(groupOf(head));
  return measured(head) ? group : HEAD_GROUPS.length + group;
}
function byPlace(a2, b2) {
  return a2.rank - b2.rank || (b2.missing ?? -1) - (a2.missing ?? -1) || a2.group - b2.group || a2.name.localeCompare(b2.name, void 0, { numeric: true }) || (a2.id < b2.id ? -1 : a2.id > b2.id ? 1 : 0);
}
const placeOf = (head) => ({
  rank: rankOf(head),
  missing: missingOf(head),
  group: HEAD_GROUPS.indexOf(groupOf(head)),
  name: head.name,
  id: head.head_id
});
function groupRooms(analysis) {
  const key = (target) => `${target.type}:${target.id}`;
  const names = new Map(analysis.circuit.rooms.map((r2) => [key(r2.target), r2.name]));
  const byRoom = /* @__PURE__ */ new Map();
  for (const head of analysis.heads) {
    const id = key(head.target);
    byRoom.set(id, [...byRoom.get(id) ?? [], head]);
  }
  return [...byRoom].map(([id, members]) => {
    const heads = members.map((head) => ({ head, place: placeOf(head) })).sort((a2, b2) => byPlace(a2.place, b2.place));
    const first = heads[0];
    const name = names.get(id) ?? first.head.name;
    const { missing } = first.place;
    const room = {
      id,
      name,
      short: isShort(first.head),
      missing,
      heads: heads.map((h2) => h2.head)
    };
    return { room, place: { ...first.place, name, id } };
  }).sort((a2, b2) => byPlace(a2.place, b2.place)).map(({ room }) => room);
}
const HEAD_TEXT = {
  short_net: "heat_read_short_net",
  short_sometimes: "heat_read_short_sometimes",
  catching_up: "heat_read_catching_up",
  always_open: "heat_read_always_open",
  closed_setpoint_unknown: "heat_read_closed",
  well_served: "heat_read_well_served",
  normal: "heat_read_normal",
  not_heated: "heat_read_not_heated",
  unknown: "heat_read_unknown"
};
function headText(head) {
  return HEAD_TEXT[head.reading] ?? "heat_read_unknown";
}
function headCheck(head) {
  switch (head.reading) {
    case "short_net":
    case "short_sometimes":
      return "heat_check_short";
    case "catching_up":
      return "heat_check_late";
    case "always_open":
      return "heat_check_always_open";
    case "closed_setpoint_unknown":
      return "heat_check_closed";
    case "well_served":
      return head.throttle_candidate ? "heat_check_throttle" : null;
    default:
      return null;
  }
}
function calibrationDoubt(head) {
  return head.confidence.reasons.includes("valve_not_calibrated");
}
function notHeating(head) {
  const told = head.no_rise;
  return told?.not_heating ? { failed: told.failed_days.length, days: told.days } : null;
}
const REGULATION_TEXT = {
  open_while_warm: "heat_check_reg_open",
  closed_while_cold: "heat_check_reg_closed"
};
function notRegulating(head) {
  const told = head.regulation;
  const text = told?.code ? REGULATION_TEXT[told.code] : void 0;
  return told && text ? {
    text,
    flagged: told.flagged_days.length,
    days: told.days,
    both: told.reasons.some((r2) => r2 in REGULATION_TEXT),
    sensor: !told.reasons.includes("no_room_sensor")
  } : null;
}
function regulationUnknown(heads) {
  return heads.filter(
    (h2) => h2.regulation !== void 0 && h2.reading !== "not_heated" && !h2.regulation?.days
  ).length;
}
const CIRCUIT_TEXT = {
  water_too_hot: { title: "heat_curve_hot", text: "heat_curve_hot_text" },
  water_too_hot_by_day: { title: "heat_curve_hot_day", text: "heat_curve_hot_day_text" },
  water_too_cold: { title: "heat_curve_cold", text: "heat_curve_cold_text" },
  imbalance: { title: "heat_curve_imbalance", text: "heat_curve_imbalance_text" },
  no_clear_sign: { title: "heat_curve_none", text: "heat_curve_none_text" },
  unknown: { title: "heat_curve_unknown", text: "heat_curve_unknown_text" }
};
function circuitText(reading) {
  return CIRCUIT_TEXT[reading] ?? CIRCUIT_TEXT.unknown;
}
const REASON_TEXT = {
  few_days: "heat_why_few_days",
  gaps: "heat_why_gaps",
  setpoint_not_read: "heat_why_setpoint_not_read",
  suspect_temperature: "heat_why_suspect_temperature",
  temperature_near_radiator: "heat_why_near_radiator",
  many_heads_excluded: "heat_why_many_excluded",
  hourly_means: "heat_why_hourly",
  suspect_days: "heat_why_suspect_days",
  valve_not_calibrated: "heat_why_calibration",
  morning_not_checked: "heat_why_morning",
  no_room_sensor: "heat_why_no_sensor",
  outdoor_and_water_temperature_unknown: "heat_why_no_water",
  outdoor_temperature_unknown: "heat_why_no_outdoor",
  water_temperature_unknown: "heat_why_no_water_only",
  not_verified_on_site: "heat_why_not_verified",
  occupancy_unknown: "heat_why_occupancy",
  no_valve_history: "heat_why_no_valve",
  no_temperature_history: "heat_why_no_temperature",
  not_enough_data: "heat_why_not_enough",
  too_few_heads: "heat_why_too_few_heads",
  not_heated: "heat_read_not_heated",
  heads_left_out: "jrn_why_heads_left_out",
  volumes_changed: "jrn_why_volumes",
  volumes_unavailable: "jrn_why_volumes_file",
  weather_not_corrected: "jrn_why_weather",
  setpoint_changed: "jrn_why_setpoint",
  sensor_changed: "jrn_why_sensor",
  heads_changed: "jrn_why_heads",
  other_change: "jrn_why_other",
  days_left_out: "jrn_why_left_out",
  too_early: "jrn_why_early",
  before_unknown: "jrn_why_before",
  after_unknown: "jrn_why_after"
};
function reasonText(reason) {
  return REASON_TEXT[reason] ?? "heat_why_other";
}
const ERROR_TEXT = {
  unknown_command: "heat_err_old",
  // Un champ que l'intégration ne connaît pas encore.
  invalid_format: "heat_err_old",
  unauthorized: "heat_err_rights",
  not_admin: "heat_err_rights",
  recorder_unavailable: "heat_err_recorder",
  invalid_period: "heat_err_period",
  unknown_target: "heat_err_target",
  grouped_device: "heat_err_target",
  journal_unavailable: "jrn_err_file",
  journal_not_saved: "jrn_err_disk",
  unknown_change: "jrn_err_gone",
  invalid_date: "jrn_problem_date",
  missing_value: "jrn_problem_value",
  invalid_comparison: "jrn_err_comparison",
  volumes_unavailable: "heat_vol_err_file",
  volumes_not_saved: "jrn_err_disk",
  probes_unavailable: "heat_probe_err_file",
  probes_not_saved: "jrn_err_disk",
  unknown_sensor: "heat_probe_err_gone",
  not_a_temperature: "heat_probe_err_kind",
  unknown_volume: "heat_vol_err_gone",
  missing_name: "heat_vol_err_name",
  name_taken: "heat_vol_err_taken"
};
function errorKey(code) {
  return ERROR_TEXT[code] ?? "heat_err_other";
}
const LEVEL_TEXT = {
  none: "heat_level_none",
  low: "heat_level_low",
  medium: "heat_level_medium"
};
function levelText(level) {
  return LEVEL_TEXT[level] ?? "heat_level_low";
}
function medianRise(heads) {
  const all = heads.map((h2) => h2.rise.c_per_h).filter((v2) => v2 !== null).sort((a2, b2) => a2 - b2);
  if (all.length < 3) {
    return null;
  }
  const mid = all.length >> 1;
  return all.length % 2 ? all[mid] : (all[mid - 1] + all[mid]) / 2;
}
function curveDays(analysis) {
  if (analysis.indicators.readings === 0) {
    return [];
  }
  const read = new Map(analysis.indicators.days.map((d2) => [d2.day, d2]));
  const suspect = new Set(analysis.indicators.suspect_days);
  return [.../* @__PURE__ */ new Set([...analysis.occupancy.days, ...read.keys()])].sort().map((day) => {
    const figures = read.get(day) ?? null;
    return {
      day,
      figures: figures && figures.readings > 0 ? figures : null,
      suspect: suspect.has(day)
    };
  });
}
function excludedHeads(analysis) {
  const names = new Map(analysis.heads.map((h2) => [h2.head_id, h2.name]));
  const out = /* @__PURE__ */ new Map();
  for (const { head_id, reason } of analysis.indicators.excluded) {
    out.set(reason, [...out.get(reason) ?? [], names.get(head_id) ?? head_id]);
  }
  return [...out].map(([reason, list]) => ({ reason, names: list.sort() }));
}
function beyondKept(window2, days) {
  return days > window2.recorder_keep_days;
}
const heatingStyles = i$4`
  :host {
    --net: #dc3c3d;
    --sometimes: #fbb315;
    --ample: #257de0;
    --neutral: #7d7d7d;
    --q1: #b6d5f8;
    --q2: #519ced;
    --q3: #0f4a96;
  }
  :host([dark]) {
    --ample: #338ced;
    --neutral: #8f8f8f;
    --q1: #1757ac;
    --q2: #519ced;
    --q3: #b6d5f8;
  }
  .lead {
    margin: 0 0 12px;
    font-size: 0.9rem;
    line-height: 1.45;
    color: var(--ink2);
  }
  a {
    color: var(--ink);
  }
  .settings {
    margin-top: 10px;
    padding: 0 12px;
    border: 1px solid var(--grid);
    border-radius: 8px;
  }
  .settings summary {
    padding: 10px 0;
    color: var(--ink);
  }
  .settings input[type="time"] {
    min-height: 44px;
    box-sizing: border-box;
    padding: 8px 12px;
    border: 1px solid var(--axis);
    border-radius: 8px;
    background: transparent;
    color: var(--ink);
    font: inherit;
  }
  :host([dark]) .settings input[type="time"] {
    color-scheme: dark;
  }
  .settings[open] {
    padding-bottom: 12px;
  }
  fieldset {
    margin: 0 0 12px;
    padding: 0;
    border: 0;
    min-width: 0;
  }
  legend {
    padding: 0 0 4px;
    font-weight: 600;
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 0 12px;
  }
  .choices label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    cursor: pointer;
  }
  .choices .mark {
    color: var(--ink2);
    font-size: max(12px, 0.75rem);
  }
  .hours,
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .primary {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--surface);
  }
  .problem {
    margin: 0 0 8px;
    font-weight: 600;
  }
  .reading.alert {
    border-left-color: var(--sometimes);
  }
  .reading.net {
    border-left-color: var(--net);
  }
  .reading.ample {
    border-left-color: var(--ample);
  }
  .reading ul,
  .why ul {
    margin: 4px 0 0;
    padding-left: 18px;
  }
  .reading .actions {
    margin-top: 8px;
  }
  .reading ol {
    margin: 4px 0 0;
    padding-left: 20px;
  }
  .tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .shape {
    flex: none;
    width: 14px;
    height: 14px;
  }
  .mark-net {
    fill: var(--net);
  }
  .mark-sometimes {
    fill: var(--sometimes);
  }
  .mark-late {
    fill: var(--surface);
    stroke: var(--sometimes);
    stroke-width: 2;
  }
  .mark-ample {
    fill: var(--ample);
  }
  .mark-normal {
    fill: var(--neutral);
  }
  .mark-check,
  .mark-off,
  .mark-unknown {
    fill: var(--surface);
    stroke: var(--neutral);
    stroke-width: 2;
  }
  .reading.fine {
    border-left-color: var(--ample);
  }
  .cases {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .cases button {
    text-align: left;
  }
  .cases button[aria-pressed="true"] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--surface);
  }
  .cases .more-cases {
    border-style: dashed;
  }
  .compare {
    margin-top: 12px;
  }
  .compare label {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    max-width: 100%;
  }
  .case {
    margin-top: 14px;
    padding: 0 12px 12px;
    border: 1px solid var(--grid);
    border-radius: 8px;
    font-size: 0.92rem;
    line-height: 1.45;
  }
  .case h3 {
    margin-top: 12px;
    font-size: 1rem;
    color: var(--ink);
  }
  .case ol {
    margin: 4px 0 0;
    padding-left: 20px;
  }
  .case .actions {
    margin-top: 10px;
  }
  .rows {
    margin: 4px 0 12px;
    padding: 0;
    list-style: none;
  }
  .rows li {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 4fr) minmax(0, 4fr);
    gap: 4px 12px;
    align-items: center;
    padding: 8px 0;
    border-top: 1px solid var(--grid);
  }
  .bars i {
    display: block;
    height: 8px;
    margin: 2px 0;
    border-radius: 0 3px 3px 0;
  }
  .heads td:first-child,
  .days td:first-child {
    text-align: left;
  }
  .heads .head > * {
    border-bottom: 0;
  }
  .heads .room > th {
    padding-top: 18px;
    border-bottom: 2px solid var(--axis);
    font-size: 1rem;
    font-weight: 600;
  }
  .heads .room .sub {
    font-size: max(12px, 0.875rem);
  }
  .heads .more td {
    padding-top: 0;
    text-align: left;
    white-space: normal;
    line-height: 1.45;
  }
  .heads .what,
  .days th.split {
    text-align: left;
    white-space: normal;
  }
  .table table {
    font-size: 0.875rem;
  }
  .heads td .sub {
    white-space: normal;
  }
  .heads tbody th {
    font-weight: 500;
  }
  .heads .more p {
    margin: 0 0 4px;
  }
  .sub {
    display: block;
    color: var(--ink2);
    font-size: max(12px, 0.75rem);
  }
  .why {
    margin: 0;
  }
  .bar {
    display: flex;
    gap: 2px;
    height: 16px;
    min-width: 140px;
  }
  .bar i {
    border-radius: 3px;
  }
  .b1 {
    background: var(--q1);
    fill: var(--q1);
  }
  .b2 {
    background: var(--q2);
    fill: var(--q2);
  }
  .b3 {
    background: var(--q3);
    fill: var(--q3);
  }
  .days tbody th {
    white-space: nowrap;
  }
  .days td.split {
    width: 50%;
    text-align: left;
  }
  .suspect {
    font-weight: 600;
  }
  button.link {
    margin-top: 6px;
    font-size: max(12px, 0.85rem);
  }
  @media (max-width: 640px) {
    .rows li {
      grid-template-columns: minmax(0, 1fr);
    }
    .heads thead,
    .days thead {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .heads table,
    .heads tbody,
    .days table,
    .days tbody {
      display: block;
    }
    .heads .more,
    .days tr {
      border-bottom: 1px solid var(--grid);
    }
    .heads .more {
      padding-bottom: 8px;
    }
    .days tr {
      padding: 8px 0;
    }
    .heads .head {
      padding-top: 8px;
    }
    .heads .room {
      padding: 14px 0 4px;
      border-bottom: 2px solid var(--axis);
    }
    .heads tr,
    .days tr {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 2px 12px;
    }
    .heads tr > *,
    .days tr > * {
      padding: 0;
      border: 0;
      text-align: left;
      white-space: normal;
    }
    .heads tbody th,
    .heads td.what,
    .heads .more td,
    .days tbody th,
    .days td.split {
      grid-column: 1 / -1;
      width: auto;
    }
    .heads td[data-label]::before,
    .days td[data-label]::before {
      content: attr(data-label) " ";
      color: var(--ink2);
    }
    .heads .more {
      margin-top: 4px;
    }
    .heads .room > th {
      padding: 0;
      border: 0;
    }
  }
  /* Doigt : 44 px au moins, comme sur les autres pages (voir aussi roomHistoryStyles). */
  @media (max-width: 600px), (pointer: coarse) {
    .choices label {
      min-height: 44px;
    }
    .settings summary {
      padding: 14px 0;
    }
    .reading a,
    .heads a {
      display: inline-flex;
      align-items: center;
      min-width: 44px;
      min-height: 44px;
    }
  }
`;
const roomHistoryStyles = i$4`
  :host {
    display: block;
    --s0: #257de0;
    --s1: #f47230;
    --s2: #00b894;
    --s3: #f2a600;
    --s4: #ee7fac;
    --s5: #008a17;
    --s6: #6a4ce2;
    --s7: #ec4647;
    --grid: #e7e7e7;
    --axis: #c2c2c2;
    --ink: var(--primary-text-color, #191919);
    --ink2: var(--secondary-text-color, #666);
    --surface: var(--card-background-color, #fff);
  }
  :host([dark]) {
    --s0: #338ced;
    --s1: #e76624;
    --s2: #00a888;
    --s3: #d28e05;
    --s4: #e24d8b;
    --s5: #0aac23;
    --s6: #9887ef;
    --s7: #eb6263;
    --grid: #303030;
    --axis: #474747;
    --ink: var(--primary-text-color, #efefef);
    --ink2: var(--secondary-text-color, #9c9c9c);
    --surface: var(--card-background-color, #191919);
  }
  section {
    background: var(--surface);
    color: var(--ink);
    border-radius: 12px;
    padding: 14px 16px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  }
  h2 {
    font-size: 1.1rem;
    font-weight: 500;
    margin: 0 0 10px;
  }
  h3 {
    font-size: max(12px, 0.85rem);
    font-weight: 600;
    margin: 18px 0 4px;
    color: var(--ink2);
  }
  .history-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 16px;
  }
  .history-head h2 {
    margin: 0;
  }
  /* La page ne saute pas quand on passe d'une pièce à la suivante. */
  .loading {
    min-height: 260px;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  select,
  button {
    font: inherit;
    font-size: 0.9rem;
    min-height: 36px;
    color: var(--ink);
    background: var(--surface);
    border: 1px solid var(--axis);
    border-radius: 8px;
    padding: 4px 10px;
  }
  select {
    max-width: 100%;
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .filters button[aria-pressed="true"] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--surface);
  }
  :focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
    outline-offset: 2px;
  }
  .group {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  .dates {
    font-size: 0.9rem;
    padding: 0 4px;
  }
  .reading {
    margin: 14px 0 0;
    padding: 10px 12px;
    border-left: 4px solid var(--axis);
    border-radius: 0 8px 8px 0;
    background: var(--secondary-background-color, rgba(127, 127, 127, 0.08));
    font-size: 0.92rem;
    line-height: 1.45;
  }
  .reading b {
    display: block;
    font-weight: 600;
  }
  .reading p {
    margin: 4px 0 0;
  }
  .note,
  .absent {
    margin: 4px 0;
    font-size: max(12px, 0.8rem);
    line-height: 1.4;
    color: var(--ink2);
  }
  .absent {
    font-style: italic;
  }
  .busy {
    opacity: 0.5;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    font-size: max(12px, 0.8rem);
    color: var(--ink2);
  }
  .legend span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 24px;
  }
  .key {
    flex: none;
    width: 18px;
    height: 4px;
  }
  .charts {
    position: relative;
  }
  svg {
    display: block;
    width: 100%;
    overflow: visible;
    touch-action: pan-y;
  }
  svg text {
    fill: var(--ink2);
    font-size: 11px;
  }
  .grid {
    stroke: var(--grid);
  }
  .cursor {
    stroke: var(--ink2);
  }
  .line {
    fill: none;
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .setpoint {
    stroke: var(--ink2);
    stroke-width: 1.5;
    stroke-dasharray: 6 4;
    stroke-linecap: butt;
  }
  .sensor {
    stroke: var(--ink);
  }
  .off {
    fill: var(--grid);
  }
  .exercise {
    fill: var(--ink2);
    opacity: 0.55;
  }
  .hatch {
    stroke: var(--axis);
    stroke-width: 1.5;
  }
  .hatch-box {
    stroke: var(--axis);
    stroke-width: 1;
  }
  .swatch {
    flex: none;
    width: 14px;
    height: 10px;
  }
  .tip {
    position: absolute;
    top: 0;
    z-index: 3;
    box-sizing: border-box;
    width: 210px;
    padding: 6px 10px;
    border: 1px solid var(--axis);
    border-radius: 8px;
    background: var(--surface);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
    font-size: max(12px, 0.78rem);
    pointer-events: none;
  }
  .tip.dock {
    position: fixed;
    top: auto;
    right: 8px;
    bottom: calc(8px + var(--safe-area-inset-bottom, 0px));
    left: 8px;
    width: auto;
    columns: 2;
    column-gap: 16px;
  }
  .tip.dock strong {
    display: block;
    column-span: all;
  }
  .tip.dock .note {
    margin: 0;
    break-after: avoid;
  }
  .tip div {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .tip b {
    margin-left: auto;
    font-weight: 600;
    white-space: nowrap;
  }
  .tip .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  details {
    margin-top: 16px;
    font-size: max(12px, 0.85rem);
  }
  summary {
    cursor: pointer;
    color: var(--ink2);
  }
  .table {
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 5px 8px;
    border-bottom: 1px solid var(--grid);
    text-align: right;
    white-space: nowrap;
  }
  th:first-child,
  td:first-child {
    text-align: left;
    white-space: normal;
  }
  thead th {
    color: var(--ink2);
    font-weight: 600;
  }
  tbody th {
    font-weight: 400;
  }
  /* Doigt : 44 px au moins, comme sur les autres pages. */
  @media (max-width: 600px), (pointer: coarse) {
    select,
    button {
      box-sizing: border-box;
      min-width: 44px;
      min-height: 44px;
    }
    summary {
      box-sizing: border-box;
      min-height: 44px;
      padding: 14px 0;
    }
  }
`;
var __defProp$6 = Object.defineProperty;
var __getOwnPropDesc$6 = Object.getOwnPropertyDescriptor;
var __decorateClass$6 = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc$6(target, key) : target;
  for (var i3 = decorators.length - 1, decorator; i3 >= 0; i3--)
    if (decorator = decorators[i3])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp$6(target, key, result);
  return result;
};
function volumeDraft(analysis, choice, volume) {
  const all = placesOf(analysis);
  const own = all.find((p2) => volume !== null && p2.volume === volume);
  const near = /* @__PURE__ */ new Set([...choice.flatMap((i3) => all[i3].head_ids), ...own?.head_ids ?? []]);
  if (own) {
    const absent = (own.absent ?? []).map((h2) => h2.head_id);
    return { volume, name: own.name, heads: /* @__PURE__ */ new Set([...own.head_ids, ...absent]), near };
  }
  const joined = choice.length === 2 ? choice.flatMap((i3) => all[i3].head_ids) : [];
  return { volume: null, name: "", heads: new Set(joined), near };
}
function roomChoices(analysis, shown, volume) {
  const all = placesOf(analysis);
  const names = new Map(analysis.heads.map((h2) => [h2.head_id, h2.name]));
  return analysis.circuit.rooms.filter((r2) => r2.head_ids.length > 0).map((room) => ({
    id: room.target.id,
    name: room.name,
    near: room.head_ids.some((h2) => shown.has(h2)),
    heads: room.head_ids.map((id) => {
      const at = all.find((p2) => p2.volume && p2.volume !== volume && p2.head_ids.includes(id));
      return { id, name: names.get(id) ?? room.name, elsewhere: at?.name ?? null };
    }).sort((a2, b2) => a2.name.localeCompare(b2.name, void 0, { numeric: true }))
  })).sort(
    (a2, b2) => Number(b2.near) - Number(a2.near) || a2.name.localeCompare(b2.name, void 0, { numeric: true })
  );
}
function scopeOf({ circuit }) {
  return circuit.id !== null ? { circuit: circuit.id } : { targets: circuit.rooms.map((r2) => r2.target) };
}
let DanfossAllyVolumes = class extends i$1 {
  constructor() {
    super(...arguments);
    this.names = [];
    this.choice = null;
    this.canEdit = false;
    this.busy = false;
    this.dark = false;
    this._draft = null;
    this._saving = false;
    this._problem = null;
    this._problemAt = null;
  }
  willUpdate(changed) {
    const { analysis, choice } = this;
    const oldChoice = changed.has("choice") ? changed.get("choice") : choice;
    const old = changed.get("analysis") ?? analysis;
    const chosen = !changed.has("analysis") && String(oldChoice) !== String(choice);
    if (chosen || JSON.stringify(scopeOf(old)) !== JSON.stringify(scopeOf(analysis))) {
      this._draft = null;
      this._problem = null;
    }
  }
  render() {
    const all = this.analysis.comparisons;
    const lost = all?.lost_volumes ?? [];
    return b`
      ${all?.volumes_unavailable ? b`<p class="reading alert">${t$1(this.hass, "heat_vol_unavailable")}</p>` : A}
      ${lost.map(
      (v2) => b`<div class="note">
          ${t$1(this.hass, "heat_vol_lost", { name: v2.name, names: v2.heads.join(", ") })}
          ${this.canEdit ? b`<button
                  ?disabled=${this._saving || this.busy}
                  @click=${() => this._delete(v2.volume, v2.name, v2.volume)}
                >
                  ${t$1(this.hass, "heat_vol_delete", { name: v2.name })}
                </button>
                ${this._renderProblem(v2.volume)}` : A}
        </div>`
    )}
      ${this.choice && all && !all.volumes_unavailable ? this._renderPanel(this.choice) : this._renderProblem()}
    `;
  }
  /** Le refus se dit à côté du bouton utilisé. */
  _renderProblem(at = null) {
    return this._problem && this._problemAt === at ? b`<p class="problem" role="alert">${t$1(this.hass, this._problem)}</p>` : A;
  }
  _renderPanel(choice) {
    return b`<details class="settings">
      <summary>${t$1(this.hass, "heat_vol_title")}</summary>
      <p class="note">${t$1(this.hass, "heat_vol_help")}</p>
      ${!this.canEdit ? b`<p class="note">${t$1(this.hass, "heat_vol_admin")}</p>` : this._draft ? this._renderForm(this._draft) : this._renderButtons(choice)}
    </details>`;
  }
  _renderButtons(choice) {
    const all = placesOf(this.analysis);
    const custom = all.filter((p2) => p2.volume);
    const here = choice.map((i3) => all[i3]).filter((p2) => p2.volume);
    const off = this._saving || this.busy;
    return b`${this._renderProblem()}
      <div class="actions">
        ${here.map(
      (p2) => b`<button ?disabled=${off} @click=${() => this._edit(choice, p2.volume)}>
              ${t$1(this.hass, "heat_vol_change", { name: p2.name })}
            </button>
            <button ?disabled=${off} @click=${() => this._delete(p2.volume, p2.name)}>
              ${t$1(this.hass, "heat_vol_delete", { name: p2.name })}
            </button>`
    )}
        <button ?disabled=${off} @click=${() => this._edit(choice, null)}>
          ${t$1(this.hass, "heat_vol_new")}
        </button>
        ${custom.length > 0 ? b`<button ?disabled=${off} @click=${() => this._reset()}>
              ${t$1(this.hass, "heat_vol_reset")}
            </button>` : A}
      </div>`;
  }
  _edit(choice, volume) {
    this._problem = null;
    this._draft = volumeDraft(this.analysis, choice, volume);
  }
  _renderForm(draft) {
    const rooms = roomChoices(this.analysis, draft.near, draft.volume);
    const near = rooms.filter((r2) => r2.near);
    const others = rooms.filter((r2) => !r2.near);
    const own = placesOf(this.analysis).find((p2) => draft.volume !== null && p2.volume === draft.volume);
    const gone = (own?.absent ?? []).map((h2) => ({ id: h2.head_id, name: h2.name, elsewhere: null }));
    const off = this._saving || this.busy;
    return b`<form
      @submit=${(ev) => {
      ev.preventDefault();
      void this._save();
    }}
    >
      <label class="name">
        ${t$1(this.hass, "heat_vol_name")}
        <input
          type="text"
          maxlength="60"
          placeholder=${t$1(this.hass, "heat_vol_example")}
          .value=${draft.name}
          @input=${(ev) => this._set({ name: ev.target.value })}
        />
      </label>
      <p class="heads-title">${t$1(this.hass, "heat_vol_heads")}</p>
      ${near.map((room) => this._renderHeads(room.name, room.heads))}
      ${gone.length > 0 ? this._renderHeads(t$1(this.hass, "heat_vol_gone"), gone) : A}
      ${others.length > 0 ? b`<details class="others">
            <summary>${t$1(this.hass, "heat_vol_others")}</summary>
            ${others.map((room) => this._renderHeads(room.name, room.heads))}
          </details>` : A}
      ${this._renderProblem()}
      <div class="actions">
        <button class="primary" type="submit" ?disabled=${off}>${t$1(this.hass, "jrn_save")}</button>
        <button type="button" @click=${() => (this._draft = null, this._problem = null)}>
          ${t$1(this.hass, "jrn_cancel")}
        </button>
      </div>
    </form>`;
  }
  _renderHeads(title, heads) {
    return b`<fieldset>
      <legend>${title}</legend>
      <div class="choices">
        ${heads.map(
      (h2) => b`<label>
            <input
              type="checkbox"
              .checked=${this._draft.heads.has(h2.id)}
              @change=${(ev) => {
        const now = new Set(this._draft.heads);
        ev.target.checked ? now.add(h2.id) : now.delete(h2.id);
        this._set({ heads: now });
      }}
            />
            <span
              >${h2.name}
              ${h2.elsewhere ? b`<span class="mark">${t$1(this.hass, "heat_vol_in", { name: h2.elsewhere })}</span>` : A}</span
            >
          </label>`
    )}
      </div>
    </fieldset>`;
  }
  _set(change) {
    if (this._draft) {
      this._draft = { ...this._draft, ...change };
    }
  }
  async _save() {
    const { hass, _draft: draft } = this;
    if (!hass || !draft || this._saving || this.busy) {
      return;
    }
    this._problemAt = null;
    const here = new Set(this.analysis.circuit.rooms.flatMap((r2) => r2.head_ids));
    this._problem = draft.name.trim() === "" ? "heat_vol_err_name" : [...draft.heads].some((h2) => here.has(h2)) ? null : "heat_vol_none";
    if (this._problem) {
      return;
    }
    await this._write(
      async () => (await saveVolume(hass, {
        ...scopeOf(this.analysis),
        ...draft.volume !== null ? { volume: draft.volume } : {},
        name: draft.name.trim(),
        heads: [...draft.heads]
      })).id
    );
  }
  _delete(volume, name, at = null) {
    this._remove([volume], t$1(this.hass, "heat_vol_confirm_delete", { name }), at);
  }
  _reset() {
    const all = placesOf(this.analysis).filter((p2) => p2.volume);
    const names = all.map((p2) => p2.name).join(", ");
    this._remove(all.map((p2) => p2.volume), t$1(this.hass, "heat_vol_confirm_reset", { names }));
  }
  _remove(volumes, question, at = null) {
    const { hass } = this;
    if (hass && typeof globalThis.confirm === "function" && globalThis.confirm(question)) {
      void this._write(async () => {
        await deleteVolumes(hass, volumes);
        return null;
      }, at);
    }
  }
  /** Une écriture à la fois. Faite, l'analyse est à refaire : elle ne suit plus le découpage. */
  async _write(send, at = null) {
    if (this._saving) {
      return;
    }
    this._saving = true;
    this._problem = null;
    this._problemAt = at;
    try {
      const volume = await send();
      this._draft = null;
      this.dispatchEvent(
        new CustomEvent("volumes-changed", { detail: { volume }, bubbles: true, composed: true })
      );
    } catch (err) {
      this._problem = errorKey(err instanceof ScheduleCommandError ? err.code : "unknown");
    } finally {
      this._saving = false;
    }
  }
};
DanfossAllyVolumes.styles = [
  roomHistoryStyles,
  heatingStyles,
  i$4`
      .name {
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-width: 420px;
        margin: 8px 0 12px;
        font-size: max(12px, 0.85rem);
      }
      .name input {
        box-sizing: border-box;
        width: 100%;
        min-height: 40px;
        padding: 6px 10px;
        border: 1px solid var(--axis);
        border-radius: 8px;
        background: var(--surface);
        color: var(--ink);
        /* 16 px : sinon Safari agrandit la page quand on entre dans le champ. */
        font: inherit;
        font-size: 1rem;
      }
      .heads-title {
        margin: 0 0 8px;
        font-weight: 600;
      }
      legend {
        font-size: max(12px, 0.85rem);
        font-weight: 500;
        color: var(--ink2);
      }
      .others {
        margin-bottom: 12px;
      }
      .others summary {
        padding: 10px 0;
      }
      @media (max-width: 600px), (pointer: coarse) {
        .name input {
          min-height: 44px;
        }
      }
    `
];
__decorateClass$6([
  n2({ attribute: false })
], DanfossAllyVolumes.prototype, "hass", 2);
__decorateClass$6([
  n2({ attribute: false })
], DanfossAllyVolumes.prototype, "analysis", 2);
__decorateClass$6([
  n2({ attribute: false })
], DanfossAllyVolumes.prototype, "names", 2);
__decorateClass$6([
  n2({ attribute: false })
], DanfossAllyVolumes.prototype, "choice", 2);
__decorateClass$6([
  n2({ attribute: false })
], DanfossAllyVolumes.prototype, "canEdit", 2);
__decorateClass$6([
  n2({ attribute: false })
], DanfossAllyVolumes.prototype, "busy", 2);
__decorateClass$6([
  n2({ type: Boolean, reflect: true })
], DanfossAllyVolumes.prototype, "dark", 2);
__decorateClass$6([
  r$1()
], DanfossAllyVolumes.prototype, "_draft", 2);
__decorateClass$6([
  r$1()
], DanfossAllyVolumes.prototype, "_saving", 2);
__decorateClass$6([
  r$1()
], DanfossAllyVolumes.prototype, "_problem", 2);
DanfossAllyVolumes = __decorateClass$6([
  customElement("danfoss-ally-volumes")
], DanfossAllyVolumes);
const HEATING_PERIODS = [7, 14, 28];
const DEFAULT_CHOICE = {
  circuit: null,
  rooms: [],
  period: 14,
  step: "15min",
  days: null,
  exclude: [],
  hours: null
};
function targetOf(room) {
  return isSingleHead(room) ? { type: "device", id: room.head_id ?? room.id } : { type: "room", id: room.id };
}
function usable(circuit) {
  return circuit.rooms.length > 0;
}
function buildRequest(choice, circuits, overview) {
  const what = {};
  if (choice.circuit !== null) {
    const circuit = circuits.find((c2) => c2.id === choice.circuit);
    if (!circuit || !usable(circuit)) {
      return null;
    }
    what.circuit = choice.circuit;
  } else {
    const wanted = new Set(choice.rooms);
    const rooms = (overview?.homes ?? []).flatMap((h2) => h2.rooms).filter((r2) => wanted.has(r2.id));
    if (rooms.length === 0) {
      return null;
    }
    what.targets = rooms.map(targetOf);
  }
  return {
    ...what,
    step: choice.step,
    period_days: choice.period,
    ...choice.days ? { days: [...choice.days] } : {},
    ...choice.exclude.length > 0 ? { exclude_days: [...choice.exclude] } : {},
    ...choice.hours ? { start_hour: choice.hours.start, end_hour: choice.hours.end } : {},
    ...choice.ready !== void 0 ? { ready_at: choice.ready } : {}
  };
}
function readyTime(value) {
  return value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
}
const READY_KEY = "danfoss-ally-heating-ready";
function browserReady() {
  try {
    return readyTime(globalThis.localStorage?.getItem(READY_KEY)) ?? void 0;
  } catch {
    return void 0;
  }
}
function forgetBrowserReady() {
  try {
    globalThis.localStorage?.removeItem(READY_KEY);
  } catch {
  }
}
function readyOf(choice, analysis) {
  return choice.ready !== void 0 ? choice.ready : analysis.ready_at ?? null;
}
function localDay(day) {
  const [y3, m2, d2] = day.split("-").map(Number);
  return new Date(y3, m2 - 1, d2);
}
function isoDay(date) {
  const two = (n3) => String(n3).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
function windowDays(window2) {
  const out = [];
  const last = localDay(window2.last_day).getTime();
  for (const d2 = localDay(window2.first_day); d2.getTime() <= last; d2.setDate(d2.getDate() + 1)) {
    out.push(isoDay(d2));
  }
  return out;
}
function isWeekday(day) {
  return ![0, 6].includes(localDay(day).getDay());
}
function chooseDays(choice, occupancy, selected) {
  const kept = new Set(selected);
  if (choice.days === null) {
    const found = /* @__PURE__ */ new Set([...occupancy.days, ...choice.exclude]);
    if (selected.every((d2) => found.has(d2))) {
      return { ...choice, exclude: [...found].filter((d2) => !kept.has(d2)).sort() };
    }
  }
  return { ...choice, days: [...kept].sort(), exclude: [] };
}
function settingsProblem(selected, start, end, hoursKnown) {
  if (selected.length === 0) {
    return "days";
  }
  if (start === null !== (end === null)) {
    return "hours_pair";
  }
  if (start === null || end === null) {
    return hoursKnown ? null : "hours_needed";
  }
  return start < end ? null : "hours_order";
}
const PERIODS = [1, 3, 7, 30];
const RECENT_DAYS = 3;
function timeWindow(days, back, now) {
  const midnight = (offset) => {
    const d2 = new Date(now);
    return new Date(d2.getFullYear(), d2.getMonth(), d2.getDate() + offset).getTime();
  };
  const last = 1 - back * days;
  const start = midnight(last - days);
  const end = midnight(last);
  return { start, end, until: Math.max(start, Math.min(end, now)) };
}
function numericState(st) {
  return toNumber(st.s);
}
function binaryState(st) {
  return st.s === "on" ? 1 : st.s === "off" ? 0 : null;
}
function attributeState(name) {
  return (st) => st.s === "unavailable" || st.s === "unknown" ? null : toNumber(st.a?.[name]);
}
function flagState(name) {
  return (st) => {
    const raw = st.s === "unavailable" || st.s === "unknown" ? null : st.a?.[name];
    return raw === true ? 1 : raw === false ? 0 : null;
  };
}
const EXERCISE = -1;
function withExercise(demand, exercise) {
  const proven = exercise.filter((s2) => s2.value === 1);
  return proven.length === 0 ? [...demand] : combine([demand, proven], ([d2, e2]) => d2 != null && d2 > 0 && e2 === 1 ? EXERCISE : d2 ?? null);
}
function toNumber(raw) {
  if (raw === null || raw === void 0 || raw === "" || typeof raw === "boolean") {
    return null;
  }
  const n3 = Number(raw);
  return Number.isFinite(n3) ? n3 : null;
}
function spansFromHistory(states, win, read) {
  const sorted = [...states].sort((a2, b2) => a2.lu - b2.lu);
  const out = [];
  sorted.forEach((st, i3) => {
    const next = sorted[i3 + 1];
    const start = Math.max(win.start, st.lu * 1e3);
    const end = Math.min(win.until, next ? next.lu * 1e3 : win.until);
    if (end <= start) {
      return;
    }
    const value = read(st);
    const prev = out[out.length - 1];
    if (prev && prev.end === start && prev.value === value) {
      prev.end = end;
    } else {
      out.push({ start, end, value });
    }
  });
  return out;
}
function spansFromStatistics(rows, win) {
  return [...rows].sort((a2, b2) => a2.start - b2.start).map((r2) => {
    const [min, max] = [toNumber(r2.min), toNumber(r2.max)];
    return {
      start: Math.max(win.start, r2.start),
      end: Math.min(win.until, r2.end),
      value: toNumber(r2.mean),
      avg: true,
      ...min === null ? {} : { min },
      ...max === null ? {} : { max }
    };
  }).filter((s2) => s2.end > s2.start);
}
function withOlderStatistics(history2, stats) {
  const first = history2[0];
  if (!first) {
    return [...stats];
  }
  return [...stats.filter((s2) => s2.end <= first.start), ...history2];
}
function valueAt(spans, t2) {
  let lo = 0;
  let hi = spans.length - 1;
  while (lo <= hi) {
    const mid = lo + hi >> 1;
    const s2 = spans[mid];
    if (t2 < s2.start) {
      hi = mid - 1;
    } else if (t2 >= s2.end) {
      lo = mid + 1;
    } else {
      return s2.value;
    }
  }
  return null;
}
function combine(series, fn) {
  const cuts = [...new Set(series.flatMap((s2) => s2.flatMap((x2) => [x2.start, x2.end])))].sort(
    (a2, b2) => a2 - b2
  );
  const at = series.map(() => 0);
  const out = [];
  for (let i3 = 0; i3 + 1 < cuts.length; i3 += 1) {
    const start = cuts[i3];
    const end = cuts[i3 + 1];
    const values = series.map((s2, k2) => {
      while (at[k2] < s2.length && s2[at[k2]].end <= start) {
        at[k2] += 1;
      }
      const span = s2[at[k2]];
      return span && span.start <= start ? span.value : null;
    });
    out.push({ start, end, value: fn(values) });
  }
  return out;
}
function meanOf(values) {
  const known = values.filter((v2) => v2 !== null);
  return known.length === 0 ? null : known.reduce((a2, b2) => a2 + b2, 0) / known.length;
}
function maxOf(values) {
  const known = values.filter((v2) => v2 !== null);
  return known.length === 0 || known.length < values.length ? null : Math.max(...known);
}
function spanStats(spans) {
  let covered = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const { start, end, value, min: low, max: high } of spans) {
    if (value === null) {
      continue;
    }
    covered += end - start;
    sum += value * (end - start);
    min = Math.min(min, low ?? value);
    max = Math.max(max, high ?? value);
  }
  return covered > 0 ? { covered, mean: sum / covered, min, max } : null;
}
function shareOfTime(spans, test) {
  const stats = spanStats(spans.map(({ start, end, value }) => ({ start, end, value: value === null ? null : +test(value) })));
  return stats ? stats.mean : null;
}
function coverage(spans, win) {
  const elapsed = win.until - win.start;
  return elapsed > 0 ? (spanStats(spans)?.covered ?? 0) / elapsed : 0;
}
const FULL_VALVE$1 = 90;
const MIN_COVERED_MS = 36e5;
function enough(stats) {
  return stats && stats.covered >= MIN_COVERED_MS ? stats : null;
}
const spansOf = (list) => list.map((s2) => s2.spans);
function roomReading(history2, margin) {
  const fromSensor = history2.sensors.some((s2) => s2.status === "ok");
  const read = spansOf(fromSensor ? history2.sensors : history2.temperatures);
  const room = combine(read, meanOf);
  const temperature = enough(spanStats(room));
  const each = read.map(spanStats).filter((s2) => s2 !== null);
  const gap = combine(
    [room, history2.setpoint.spans],
    ([t2, sp]) => t2 == null || sp == null ? null : t2 - sp
  );
  const valves = combine(spansOf(history2.valves), meanOf);
  const widest = combine(spansOf(history2.valves.filter((v2) => v2.status === "ok")), maxOf);
  const valve = enough(spanStats(valves));
  const relay = combine(spansOf(history2.relays), maxOf);
  return {
    temperature: temperature && {
      ...temperature,
      min: Math.min(...each.map((s2) => s2.min)),
      max: Math.max(...each.map((s2) => s2.max)),
      from: fromSensor ? "sensor" : "heads"
    },
    below: enough(spanStats(gap)) && shareOfTime(gap, (v2) => v2 < -margin),
    valve: valve && {
      mean: valve.mean,
      full: enough(spanStats(widest)) && shareOfTime(widest, (v2) => v2 >= FULL_VALVE$1)
    },
    relay: enough(spanStats(relay)) && shareOfTime(relay, (v2) => v2 > 0)
  };
}
function shareText(value) {
  const pct = value * 100;
  if (pct > 0 && pct < 1) {
    return "< 1 %";
  }
  return `${pct > 99 && pct < 100 ? 99 : Math.round(pct)} %`;
}
const NONE = "–";
const NB$2 = " ";
function dayText(hass, day) {
  return new Intl.DateTimeFormat(language(hass), {
    weekday: "short",
    day: "numeric",
    month: "short"
  }).format(localDay(day));
}
function degreesText(hass, value) {
  return value === null ? NONE : `${numberText(hass, value)}${NB$2}°C`;
}
function gapText(hass, value) {
  return value === null ? NONE : `${value > 0 ? "+" : value < 0 ? "−" : ""}${numberText(hass, Math.abs(value))}${NB$2}°C`;
}
function openingText(value) {
  return value === null ? NONE : `${Math.round(value)}${NB$2}%`;
}
function partText(value) {
  return value === null ? NONE : shareText(value).replace(/ /g, NB$2);
}
function renderConfidence(hass, confidence, open = false) {
  return b`<details class="why" ?open=${open}>
    <summary>${t$1(hass, levelText(confidence.level))}</summary>
    ${confidence.reasons.length > 0 ? b`<ul>
          ${confidence.reasons.map((r2) => b`<li>${t$1(hass, reasonText(r2), { code: r2 })}</li>`)}
        </ul>` : A}
  </details>`;
}
function noteChange(from, kind, head, comparison) {
  from.dispatchEvent(
    new CustomEvent("note-change", {
      detail: { kind, head, comparison },
      bubbles: true,
      composed: true
    })
  );
}
const headsOf = (comparison) => comparison.places.flatMap((p2) => p2.heads);
const asFields = (noted) => noted ? {
  places: noted.places.map((p2) => ({ name: p2.name, heads: p2.heads.map((h2) => h2.head_id) })),
  pair: noted.pair
} : null;
const scopeKey = ({ circuit, targets }) => JSON.stringify([circuit, targets?.map((t2) => [t2.type, t2.id]) ?? null]);
function linked({ kind, circuit, targets, head, comparison, origin }) {
  return kind === "radiator" && comparison !== null && head !== null && headsOf(comparison).includes(head) && scopeKey({ circuit, targets }) === scopeKey(origin);
}
function localTime(date) {
  const two = (n3) => String(n3).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}
function lastValue(changes, { kind, head, circuit }) {
  const last = changes.find(
    (c2) => kind === "radiator" ? head !== null && c2.head_id === head : c2.kind === "curve" && circuit !== null && c2.circuit === circuit
  );
  return last?.value_after ?? "";
}
function newDraft(changes, heating, kind = "radiator", head = null, now = /* @__PURE__ */ new Date(), comparison = null) {
  const { circuit, exclude } = heating.choice;
  const targets = circuit === null ? heating.request()?.targets ?? null : null;
  return {
    id: null,
    kind,
    circuit,
    targets,
    head,
    when: localTime(now),
    before: lastValue(changes, { kind, head, circuit }),
    after: "",
    note: "",
    exclude: [...exclude],
    comparison,
    origin: { circuit, targets }
  };
}
function changeDraft(changes, draft, change) {
  const next = { ...draft, ...change };
  const proposed = draft.id === null && draft.before === lastValue(changes, draft);
  return proposed && change.before === void 0 ? { ...next, before: lastValue(changes, next) } : next;
}
function editDraft(change) {
  return {
    id: change.id,
    kind: change.kind,
    circuit: change.circuit,
    targets: change.targets,
    head: change.head_id,
    when: localTime(new Date(change.at)),
    before: change.value_before,
    after: change.value_after,
    note: change.note,
    exclude: change.exclude_days,
    comparison: asFields(change.comparison),
    origin: { circuit: change.circuit, targets: change.targets }
  };
}
function withTargets(draft, heating) {
  const targets = heating.request()?.targets;
  return draft.circuit === null && !draft.targets && targets ? { ...draft, targets } : draft;
}
function draftProblem(draft, now = /* @__PURE__ */ new Date()) {
  if (draft.circuit === null && !draft.targets?.length) {
    return "jrn_problem_circuit";
  }
  if (draft.kind === "radiator" && !draft.head) {
    return "jrn_problem_radiator";
  }
  const at = new Date(draft.when);
  if (Number.isNaN(at.getTime()) || at > now || at.getFullYear() < 2e3) {
    return "jrn_problem_date";
  }
  return draft.after.trim() === "" ? "jrn_problem_value" : null;
}
function draftFields(draft) {
  return {
    kind: draft.kind,
    at: new Date(draft.when).toISOString(),
    ...draft.circuit !== null ? { circuit: draft.circuit } : { targets: draft.targets ?? [] },
    ...draft.kind === "radiator" && draft.head ? { head: draft.head } : {},
    value_before: draft.before.trim(),
    value_after: draft.after.trim(),
    note: draft.note.trim(),
    exclude_days: draft.exclude,
    // Corrigé, un réglage garde sa comparaison sans la renvoyer : les noms restent ceux du jour.
    ...draft.id === null && draft.comparison && linked(draft) ? { comparison: draft.comparison } : {}
  };
}
function radiators(draft, circuits, overview, rooms) {
  const known = (overview?.homes ?? []).flatMap((h2) => h2.rooms);
  const names = new Map(rooms.flatMap((r2) => r2.heads.map((h2) => [h2.device_id, h2.name])));
  for (const room of known.filter(isSingleHead)) {
    names.set(room.head_id ?? room.id, room.head_name ?? room.name);
  }
  const heads = [];
  if (draft.circuit !== null) {
    for (const room of circuits.find((c2) => c2.id === draft.circuit)?.rooms ?? []) {
      room.head_ids.forEach((id, i3) => {
        const own = room.head_ids.length > 1 ? `${room.name} #${i3 + 1}` : room.name;
        heads.push({ id, name: names.get(id) ?? own });
      });
    }
  } else {
    const wanted = new Set((draft.targets ?? []).map((t2) => t2.id));
    for (const room of known.filter((r2) => wanted.has(targetOf(r2).id))) {
      const ids = isSingleHead(room) ? [room.head_id ?? room.id] : (rooms.find((r2) => r2.id === room.id)?.heads ?? []).map((h2) => h2.device_id);
      heads.push(...ids.map((id) => ({ id, name: names.get(id) ?? room.name })));
    }
  }
  return heads.sort((a2, b2) => a2.name.localeCompare(b2.name, void 0, { numeric: true }));
}
function usableCircuits(circuits) {
  return circuits.filter((c2) => c2.id !== null && usable(c2));
}
const HEAD_ROWS = [
  ["jrn_row_temperature", "degrees", (s2) => s2.head?.temperature],
  ["jrn_row_setpoint", "degrees", (s2) => s2.head?.setpoint],
  ["jrn_row_valve", "opening", (s2) => s2.head?.valve_mean],
  ["jrn_row_full", "part", (s2) => s2.head?.full_open_share],
  ["jrn_row_short", "part", (s2) => s2.head?.short_share],
  ["jrn_row_rise", "rise", (s2) => s2.head?.rise]
];
const CIRCUIT_ROWS = [
  ["jrn_row_median", "opening", (s2) => s2.circuit.valve_median],
  ["jrn_row_closed", "part", (s2) => s2.circuit.nearly_closed_share],
  ["jrn_row_circuit_full", "part", (s2) => s2.circuit.full_open_share],
  ["jrn_row_cold", "part", (s2) => s2.circuit.cold_share],
  ["jrn_row_short_heads", "count", (s2) => s2.circuit.short_heads],
  ["jrn_row_judged", "count", (s2) => s2.circuit.judged_heads]
];
function comparisonRows(what, before, after) {
  return (what === "head" ? HEAD_ROWS : CIRCUIT_ROWS).map(([label, format, pick2]) => {
    const one = pick2(before) ?? null;
    const two = after ? pick2(after) ?? null : null;
    const change = one === null || two === null ? null : two - one;
    return { label, format, before: one, after: two, change };
  }).filter((row) => row.before !== null || row.after !== null);
}
var __defProp$5 = Object.defineProperty;
var __getOwnPropDesc$5 = Object.getOwnPropertyDescriptor;
var __decorateClass$5 = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc$5(target, key) : target;
  for (var i3 = decorators.length - 1, decorator; i3 >= 0; i3--)
    if (decorator = decorators[i3])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp$5(target, key, result);
  return result;
};
const FULL_VALVE = 100;
const FULL_TEMPERATURE = 35;
function shape(group, x2, y3, cls = `mark-${group}`) {
  switch (group) {
    case "net":
      return w`<path class=${cls} d="M${x2} ${y3 - 6}L${x2 + 6.5} ${y3 + 5}H${x2 - 6.5}Z"></path>`;
    case "sometimes":
    case "late":
      return w`<path class=${cls} d="M${x2} ${y3 - 6.5}L${x2 + 6.5} ${y3}L${x2} ${y3 + 6.5}L${x2 - 6.5} ${y3}Z"></path>`;
    case "check":
      return w`<rect class=${cls} x=${x2 - 4.5} y=${y3 - 4.5} width="9" height="9"></rect>`;
    default:
      return w`<circle class=${cls} cx=${x2} cy=${y3} r="5"></circle>`;
  }
}
let DanfossAllyBalancing = class extends i$1 {
  constructor() {
    super(...arguments);
    this.overview = null;
    this.dark = false;
    this.canNote = false;
    this.busy = false;
    this._picked = null;
    this._allCases = false;
    this._wanted = null;
  }
  willUpdate(changed) {
    const old = changed.get("analysis");
    if (old && divisionKey(old) !== divisionKey(this.analysis)) {
      this._picked = null;
      this._allCases = false;
    }
    const saved = old && this._wanted ? choiceOf(this.analysis, this._wanted) : null;
    if (saved) {
      this._picked = saved;
      this._wanted = null;
    }
  }
  render() {
    const rooms = groupRooms(this.analysis);
    const heads = rooms.flatMap((r2) => r2.heads);
    const all = this.analysis.comparisons;
    return b`
      ${this.analysis.indicators.reading === "water_too_cold" ? b`<div class="reading alert">
            ${t$1(this.hass, "heat_bal_everywhere")}
            <a
              href=${this.nav.href(CURVE_PATH)}
              @click=${(ev) => this.nav.navigate(CURVE_PATH, ev)}
              >${t$1(this.hass, "tab_curve")}</a
            >
          </div>` : A}
      ${all ? this._renderComparisons(all) : b`<div class="reading alert">${t$1(this.hass, "heat_err_old")}</div>`}
      <details class="settings">
        <summary>${t$1(this.hass, "heat_help_title")}</summary>
        ${this._renderCauses()} ${this._renderMethod()}
      </details>
      ${heads.length > 0 ? b`<details class="settings">
            <summary>${t$1(this.hass, "heat_table_title")}</summary>
            ${this._renderTable(rooms, heads)}
          </details>` : A}
    `;
  }
  _renderShape(group) {
    return b`<svg class="shape" viewBox="0 0 14 14" aria-hidden="true">${shape(group, 7, 7)}</svg>`;
  }
  // --- Comparaisons ----------------------------------------------------------------------------
  _renderComparisons(all) {
    const choice = currentChoice(all, this._picked);
    return b`
      ${this._renderCases(all, choice)} ${this._renderChoice(choice)}
      ${choice ? this._renderCase(all, readCase(this.analysis, choice, this._names)) : A}
      ${knowsVolumes(all) ? b`<danfoss-ally-volumes
        .hass=${this.hass}
        .analysis=${this.analysis}
        .names=${this._names}
        .choice=${choice}
        .canEdit=${this.canNote}
        .busy=${this.busy}
        ?dark=${this.dark}
        @volumes-changed=${(ev) => this._wanted = ev.detail.volume}
      ></danfoss-ally-volumes>` : A}
    `;
  }
  get _names() {
    return roomNames(
      this.analysis,
      (id) => findRoom(this.overview, id)?.home.name,
      (name) => t$1(this.hass, "heat_vol_rest", { name })
    );
  }
  _caseName(choice) {
    const all = this._names;
    const names = choice.map((i3) => all[i3] ?? "?");
    return names.length === 1 ? t$1(this.hass, "heat_cmp_inside", { room: names[0] }) : names.join(" ↔ ");
  }
  _renderCases(all, choice) {
    const cases = all.to_look_at;
    const shown = this._allCases ? cases : cases.slice(0, FIRST_CASES);
    const names = this._names;
    const alone = all.short_alone.map((i3) => names[i3] ?? "?").join(", ");
    return b`
      <h3>${t$1(this.hass, "heat_cmp_title")}</h3>
      ${cases.length > 0 ? b`<div class="cases" role="group" aria-label=${t$1(this.hass, "heat_cmp_title")}>
            ${shown.map(
      (c2) => b`<button
                aria-pressed=${isPicked(c2, choice) ? "true" : "false"}
                @click=${() => this._picked = c2}
              >
                ${this._caseName(c2)}
              </button>`
    )}
            ${shown.length < cases.length ? b`<button class="more-cases" @click=${() => this._allCases = true}>
                  ${t$1(this.hass, "heat_cmp_more", { n: cases.length - shown.length })}
                </button>` : A}
          </div>` : alone ? A : this._renderNoCase()}
      ${alone ? b`<p class="note">${t$1(this.hass, "heat_cmp_alone", { names: alone })}</p>` : A}
      ${this._renderBottlenecks(all, names)}
    `;
  }
  /** Les lieux qui manquent de chaleur pendant que les autres ont de la marge. */
  _renderBottlenecks(all, names) {
    const places = all.bottlenecks?.places ?? [];
    if (places.length === 0) {
      return A;
    }
    return b`<div class="reading alert">
      <b>${t$1(this.hass, "heat_neck_title")}</b>
      <ul>
        ${places.map(
      (p2) => b`<li>
            ${t$1(this.hass, p2.reading === "clear" ? "heat_neck_clear" : "heat_neck_sometimes", {
        name: names[p2.place] ?? "?",
        share: partText(p2.share),
        n: p2.held_days,
        days: p2.days
      })}
          </li>`
    )}
      </ul>
      ${t$1(
      this.hass,
      // Tout le circuit manque de chaleur : ne pas dire qu'une eau plus chaude ne servirait qu'à eux.
      this.analysis.indicators.reading === "water_too_cold" ? "heat_neck_text_cold" : "heat_neck_text"
    )}
    </div>`;
  }
  /** Rien à regarder : ne dire « rien à régler » que de ce qui a été comparé, sans démentir le tableau. */
  _renderNoCase() {
    const { judged, missing } = compared(this.analysis);
    if (judged === 0) {
      return b`<div class="reading">${t$1(this.hass, "heat_cmp_unknown")}</div>`;
    }
    const sometimes = this.analysis.heads.some(
      (h2) => isShort(h2) || groupOf(h2) === "late" || notHeating(h2) !== null || notRegulating(h2) !== null
    ) || (this.analysis.comparisons?.bottlenecks?.places.length ?? 0) > 0;
    return b`<div class="reading ${sometimes || missing > 0 ? "" : "fine"}">
      ${t$1(this.hass, sometimes ? "heat_cmp_none_sometimes" : "heat_cmp_none")}
      ${missing > 0 ? t$1(this.hass, "heat_cmp_missing", { n: missing }) : A}
    </div>`;
  }
  /** Comparer ce que l'on veut : une pièce, puis ses radiateurs entre eux ou une autre pièce. */
  _renderChoice(choice) {
    const rooms = this._names.map((name, i3) => ({ i: i3, name }));
    rooms.sort((a2, b2) => a2.name.localeCompare(b2.name, void 0, { numeric: true }));
    const first = choice?.[0];
    const second = choice?.[1];
    const pick2 = (a2, b2) => {
      if (b2 !== null && b2 !== a2) {
        this._picked = [a2, b2];
      } else if (hasSeveral(this.analysis, a2)) {
        this._picked = [a2];
      } else {
        const other = rooms.find((r2) => r2.i !== a2);
        this._picked = other ? [a2, other.i] : [a2];
      }
    };
    return b`<div class="filters compare">
      <label
        >${t$1(this.hass, "heat_cmp_pick")}
        <select
          @change=${(ev) => pick2(Number(ev.target.value), second ?? null)}
        >
          ${first === void 0 ? b`<option value="" selected disabled>${t$1(this.hass, "heat_cmp_pick_room")}</option>` : A}
          ${rooms.map(
      (r2) => b`<option value=${r2.i} .selected=${r2.i === first}>${r2.name}</option>`
    )}
        </select>
      </label>
      ${first === void 0 ? A : b`<label
            >${t$1(this.hass, "heat_cmp_with")}
            <select
              @change=${(ev) => {
      const { value } = ev.target;
      pick2(first, value === "" ? null : Number(value));
    }}
            >
              ${hasSeveral(this.analysis, first) ? b`<option value="" .selected=${second === void 0}>
                    ${t$1(this.hass, "heat_cmp_own")}
                  </option>` : A}
              ${rooms.filter((r2) => r2.i !== first).map(
      (r2) => b`<option value=${r2.i} .selected=${r2.i === second}>${r2.name}</option>`
    )}
            </select>
          </label>`}
    </div>`;
  }
  _renderCase(all, c2) {
    const todo = steps(c2);
    const names = { a: c2.favoured ?? "?", b: c2.short ?? "?" };
    const { noteHead } = c2;
    const places = placesOf(this.analysis);
    const list = (all2) => all2.join(", ");
    const period = (days) => days.length === 0 ? "–" : t$1(this.hass, "heat_cmp_period", {
      from: dayText(this.hass, days[0]),
      to: dayText(this.hass, days[days.length - 1])
    });
    return b`<div class="case">
      <h3>${this._caseName(c2.choice)}</h3>
      <div class="reading ${verdictTone(c2.result)}" role="status">
        ${t$1(this.hass, verdictText(c2), names)}
      </div>
      <p class="note">
        ${t$1(this.hass, c2.byHeadTemperature ? "heat_cmp_metric_head" : "heat_cmp_metric_valve")}
      </p>
      <div class="legend">
        <span><i class="key b1"></i>${period(all.periods[0])}</span>
        <span><i class="key b2"></i>${period(all.periods[1])}</span>
      </div>
      <ul class="rows">
        ${c2.rows.map((row) => this._renderRow(row, c2.byHeadTemperature))}
      </ul>
      ${todo.length > 0 ? b`<b>${t$1(this.hass, "heat_cmp_todo")}</b>
            <ol>
              ${todo.map((key) => b`<li>${t$1(this.hass, key, names)}</li>`)}
            </ol>` : A}
      ${this.canNote && mayAdjust(c2) ? b`<div class="actions">
            <button
              @click=${() => noteChange(
      this,
      "radiator",
      noteHead ?? void 0,
      comparisonFields(this.analysis, c2, this._names)
    )}
            >
              ${noteHead ? t$1(this.hass, "heat_cmp_note", names) : t$1(this.hass, "jrn_note_one")}
            </button>
          </div>` : A}
      ${c2.choice.map((i3) => {
      const { name, absent = [], moved = [] } = places[i3];
      return b`${absent.length > 0 ? b`<p class="note">
              ${t$1(this.hass, "heat_vol_absent", { name, names: list(absent.map((h2) => h2.name)) })}
            </p>` : A}${moved.length > 0 ? b`<p class="note">
              ${t$1(this.hass, "heat_vol_moved", { name, names: list(moved) })}
            </p>` : A}`;
    })}
    </div>`;
  }
  /** Une ligne : la barre des deux périodes, et les mêmes chiffres écrits. */
  _renderRow(row, byHead) {
    const recent = row.parts[1] ?? null;
    const value = (i3) => (byHead ? row.parts[i3]?.head_temperature : row.parts[i3]?.valve_mean) ?? null;
    const text = (v2) => byHead ? degreesText(this.hass, v2) : openingText(v2);
    const width = (v2) => `width:${Math.min(100, (v2 ?? 0) / (byHead ? FULL_TEMPERATURE : FULL_VALVE) * 100)}%`;
    return b`<li>
      <span class="who">${row.name}</span>
      <span class="bars" aria-hidden="true">
        <i class="b1" style=${width(value(0))}></i><i class="b2" style=${width(value(1))}></i>
      </span>
      <span class="what">
        ${value(0) === null && value(1) === null ? t$1(this.hass, "heat_cmp_not_read") : `${text(value(0))} → ${text(value(1))}`}
        ${recent ? b`<span class="sub"
              >${byHead ? `${t$1(this.hass, "heat_col_valve")} ${openingText(recent.valve_mean)}, ` : A}${t$1(
      this.hass,
      "heat_cmp_gap",
      {
        gap: gapText(this.hass, recent.gap),
        setpoint: degreesText(this.hass, row.setpoint)
      }
    )}</span
            >` : A}
      </span>
    </li>`;
  }
  // --- Tableau ---------------------------------------------------------------------------------
  /** Nom du radiateur, lien vers la page de sa pièce quand elle est connue. */
  _renderName(head) {
    const found = findRoom(this.overview, head.target.id);
    if (!found) {
      return b`${head.name}`;
    }
    const path = roomPath(found.room.id);
    return b`<a
      href=${this.nav.href(path)}
      title=${t$1(this.hass, "heat_open_room", { room: found.room.name })}
      @click=${(ev) => this.nav.navigate(path, ev)}
      >${head.name}</a
    >`;
  }
  _riseText(head) {
    const { c_per_h, mornings, relay_checked } = head.rise;
    if (c_per_h === null) {
      return b`–<span class="sub">${t$1(this.hass, "heat_rise_none")}</span>`;
    }
    return b`${numberText(this.hass, c_per_h)} °C/h<span class="sub"
        >${t$1(this.hass, "heat_rise_mornings", { n: mornings })}${relay_checked ? A : ` ${t$1(this.hass, "heat_rise_unchecked")}`}</span
      >`;
  }
  /** Titre d'une pièce, avec ce qui lui manque ; rien n'est chiffré sans mesure fiable. */
  _renderRoom(room, columns, rooms) {
    const { missing } = room;
    const twin = rooms.some((other) => other !== room && other.name === room.name);
    const home = twin ? findRoom(this.overview, room.heads[0].target.id)?.home.name : void 0;
    return b`<tr class="room">
      <th scope="rowgroup" colspan=${columns}>
        ${room.name}${home ? ` (${home})` : ""}
        ${!room.short ? A : missing === null ? b`<span class="sub">${t$1(this.hass, "heat_missing_unknown")}</span>` : missing >= 0.05 ? b`<span class="sub"
                  >${t$1(this.hass, "heat_missing", { value: degreesText(this.hass, missing) })}</span
                >` : A}
      </th>
    </tr>`;
  }
  _renderTable(rooms, heads) {
    const cols = ["radiator", "reading", "setpoint", "measured", "valve", "full", "rise"];
    const label = (c2) => t$1(this.hass, `heat_col_${c2}`);
    const median = medianRise(heads);
    const unknown = regulationUnknown(heads);
    return b`
      <p class="note">${t$1(this.hass, "heat_table_order")}</p>
      ${median === null ? A : b`<p class="note">
            ${t$1(this.hass, "heat_rise_median", { value: `${numberText(this.hass, median)} °C/h` })}
          </p>`}
      ${unknown > 1 ? b`<p class="note">${t$1(this.hass, "heat_reg_unknown", { n: unknown })}</p>` : A}
      <div class="table heads">
        <table>
          <thead>
            <tr>
              ${cols.map(
      (c2) => b`<th scope="col" class=${c2 === "reading" ? "what" : ""}>${label(c2)}</th>`
    )}
            </tr>
          </thead>
          ${rooms.map(
      (room) => b`<tbody>
              ${this._renderRoom(room, cols.length, rooms)}
              ${room.heads.map((head) => this._renderHead(head, cols.length, label))}
            </tbody>`
    )}
        </table>
      </div>
    `;
  }
  /** Les deux lignes d'un radiateur : ses chiffres, puis quoi vérifier et la confiance. */
  _renderHead(head, columns, label) {
    const check = headCheck(head);
    const dead = notHeating(head);
    const astray = notRegulating(head);
    return b`<tr class="head">
        <th scope="row">${this._renderName(head)}</th>
        <td class="what">
          <span class="tag"
            >${this._renderShape(groupOf(head))}${t$1(this.hass, headText(head))}</span
          >
        </td>
        <td data-label=${label("setpoint")}>${degreesText(this.hass, head.setpoint)}</td>
        <td data-label=${label("measured")}>${degreesText(this.hass, head.temperature)}</td>
        <td data-label=${label("valve")}>${openingText(head.valve_mean)}</td>
        <td data-label=${label("full")}>${partText(head.full_open_share)}</td>
        <td data-label=${label("rise")}>${this._riseText(head)}</td>
      </tr>
      <tr class="more">
        <td colspan=${columns}>
          ${dead ? b`<p>
                <b>${t$1(this.hass, "heat_check_dead_title")}</b>
                ${t$1(this.hass, "heat_check_dead", { n: dead.failed, days: dead.days })}
              </p>` : A}
          ${astray ? b`<p>
                <b>${t$1(this.hass, "heat_check_reg_title")}</b>
                ${t$1(this.hass, astray.text, { n: astray.flagged, days: astray.days })}
                ${astray.both ? t$1(this.hass, "heat_check_reg_both") : A}
                ${t$1(this.hass, astray.sensor ? "heat_check_reg_sensor" : "heat_check_reg_head")}
              </p>` : A}
          ${check ? b`<p><b>${t$1(this.hass, "heat_to_check")}</b> ${t$1(this.hass, check)}</p>` : A}
          ${calibrationDoubt(head) ? b`<p>
                <b>${t$1(this.hass, "heat_check_calibration_title")}</b>
                ${t$1(this.hass, "heat_check_calibration")}
              </p>` : A}
          ${renderConfidence(this.hass, head.confidence, head.reading === "unknown")}
          ${this.canNote ? b`<button
                class="link"
                aria-label=${`${t$1(this.hass, "jrn_note_one")} – ${head.name}`}
                @click=${() => noteChange(this, "radiator", head.head_id)}
              >
                ${t$1(this.hass, "jrn_note_one")}
              </button>` : A}
        </td>
      </tr>`;
  }
  /** Ce que la main sent sur le radiateur : les données ne donnent pas la cause. */
  _renderCauses() {
    return b`<div class="reading">
      <b>${t$1(this.hass, "heat_cause_title")}</b>
      ${t$1(this.hass, "heat_cause_text")}
      <ul>
        ${[1, 2, 3].map((n3) => b`<li>${t$1(this.hass, `heat_cause_${n3}`)}</li>`)}
      </ul>
    </div>`;
  }
  /** Marche à suivre avant de tourner un té, toujours la même. */
  _renderMethod() {
    return b`<div class="reading">
      <b>${t$1(this.hass, "heat_method_title")}</b>
      <ol>
        ${[1, 2, 3, 4].map((n3) => b`<li>${t$1(this.hass, `heat_method_${n3}`)}</li>`)}
      </ol>
    </div>`;
  }
};
DanfossAllyBalancing.styles = [roomHistoryStyles, heatingStyles];
__decorateClass$5([
  n2({ attribute: false })
], DanfossAllyBalancing.prototype, "hass", 2);
__decorateClass$5([
  n2({ attribute: false })
], DanfossAllyBalancing.prototype, "overview", 2);
__decorateClass$5([
  n2({ attribute: false })
], DanfossAllyBalancing.prototype, "nav", 2);
__decorateClass$5([
  n2({ attribute: false })
], DanfossAllyBalancing.prototype, "analysis", 2);
__decorateClass$5([
  n2({ type: Boolean, reflect: true })
], DanfossAllyBalancing.prototype, "dark", 2);
__decorateClass$5([
  n2({ attribute: false })
], DanfossAllyBalancing.prototype, "canNote", 2);
__decorateClass$5([
  n2({ attribute: false })
], DanfossAllyBalancing.prototype, "busy", 2);
__decorateClass$5([
  r$1()
], DanfossAllyBalancing.prototype, "_picked", 2);
__decorateClass$5([
  r$1()
], DanfossAllyBalancing.prototype, "_allCases", 2);
DanfossAllyBalancing = __decorateClass$5([
  customElement("danfoss-ally-balancing")
], DanfossAllyBalancing);
var __defProp$4 = Object.defineProperty;
var __getOwnPropDesc$4 = Object.getOwnPropertyDescriptor;
var __decorateClass$4 = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc$4(target, key) : target;
  for (var i3 = decorators.length - 1, decorator; i3 >= 0; i3--)
    if (decorator = decorators[i3])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp$4(target, key, result);
  return result;
};
const SLOPE_TEXT = {
  even: { title: "heat_slope_even", text: "heat_slope_even_text" },
  too_flat: { title: "heat_slope_flat", text: "heat_slope_flat_text" },
  too_steep: { title: "heat_slope_steep", text: "heat_slope_steep_text" }
};
const SLOPE_WHY = {
  circuit_unknown: "heat_slope_why_circuit",
  outdoor_not_read: "heat_slope_why_outdoor",
  weather_alike: "heat_slope_why_alike",
  valves_at_their_limit: "heat_slope_why_limit",
  suspect_days: "heat_slope_why_suspect",
  against_circuit: "heat_slope_why_against"
};
function slopeText(slope) {
  return SLOPE_TEXT[slope.reading] ?? {
    title: "heat_slope_unknown",
    text: SLOPE_WHY[slope.reasons[0] ?? ""] ?? "heat_slope_why_other"
  };
}
function renderSlope(hass, slope) {
  if (!slope) {
    return A;
  }
  const { title, text } = slopeText(slope);
  const side = (label, s2) => b`<li>
    ${t$1(hass, label, { n: s2.days.length, outdoor: degreesText(hass, s2.outdoor) })}
    ${s2.water === null ? A : t$1(hass, "heat_slope_water", { water: degreesText(hass, s2.water) })}
    ${t$1(hass, "heat_slope_valves", {
    median: openingText(s2.valve_median),
    full: partText(s2.full_open_share),
    cold: partText(s2.cold_share)
  })}
  </li>`;
  return b`<div class="reading">
    <b>${t$1(hass, title)}</b>
    ${t$1(hass, text)}
    ${slope.colder && slope.milder ? b`<ul>
          ${side("heat_slope_colder", slope.colder)} ${side("heat_slope_milder", slope.milder)}
        </ul>` : A}
    ${slope.reasons.includes("few_days") ? b`<p>${t$1(hass, "heat_slope_few")}</p>` : A}
  </div>`;
}
function probeOptions(hass) {
  return Object.values(hass?.states ?? {}).filter(
    ({ entity_id: id, attributes: a2 }) => id.startsWith("sensor.") && a2.state_class === "measurement" && ["°C", "°F", "K"].includes(String(a2.unit_of_measurement)) && hass?.entities?.[id]?.platform !== "danfoss_ally_cloud"
  ).map((s2) => ({ id: s2.entity_id, name: String(s2.attributes.friendly_name ?? s2.entity_id) })).sort((a2, b2) => a2.name.localeCompare(b2.name, void 0, { numeric: true }) || (a2.id < b2.id ? -1 : 1));
}
const GONE = "?";
const valueOf = (probe) => probe ? probe.entity_id ?? GONE : "";
let DanfossAllyProbes = class extends i$1 {
  constructor() {
    super(...arguments);
    this.canEdit = false;
    this.busy = false;
    this.dark = false;
    this._draft = {};
    this._saving = false;
    this._problem = null;
  }
  willUpdate(changed) {
    const old = changed.get("analysis");
    if (old && JSON.stringify(scopeOf(old)) !== JSON.stringify(scopeOf(this.analysis))) {
      this._draft = {};
      this._problem = null;
    } else if (old && this._changes() === null) {
      this._draft = {};
    }
  }
  render() {
    const { probes, circuit } = this.analysis;
    if (probes === void 0) {
      return A;
    }
    if (probes === null) {
      return b`<p class="reading alert">${t$1(this.hass, "heat_probe_err_file")}</p>`;
    }
    const off = this._saving || this.busy;
    return b`<details class="settings" @toggle=${(ev) => this._opened(ev)}>
      <summary>${t$1(this.hass, "heat_probe_title")}</summary>
      <p class="note">${t$1(this.hass, "heat_probe_help")}</p>
      ${this._renderProbe("outdoor", probes.outdoor)}
      ${circuit.id === null ? b`<p class="note">${t$1(this.hass, "heat_probe_by_hand")}</p>` : this._renderProbe("water", probes.water)}
      ${this._problem ? b`<p class="problem" role="alert">${t$1(this.hass, this._problem)}</p>` : A}
      ${this.canEdit ? b`<div class="actions">
            <button class="primary" ?disabled=${off || !this._changes()} @click=${() => this._save()}>
              ${t$1(this.hass, "jrn_save")}
            </button>
          </div>` : b`<p class="note">${t$1(this.hass, "heat_probe_admin")}</p>`}
    </details>`;
  }
  /** Une sonde créée depuis l'ouverture de la page doit être dans la liste. */
  _opened(ev) {
    if (ev.target.open) {
      this.dispatchEvent(new CustomEvent("probes-open"));
    }
  }
  _renderProbe(kind, probe) {
    const label = t$1(this.hass, kind === "water" ? "heat_probe_water" : "heat_probe_outdoor");
    const gone = t$1(this.hass, "heat_probe_gone");
    const none = t$1(this.hass, "heat_probe_none");
    if (!this.canEdit) {
      return b`<p>${label} : ${probe ? probe.name ?? gone : none}</p>`;
    }
    const now = valueOf(probe);
    const picked = this._draft[kind] ?? now;
    const options = [{ id: "", name: none }, ...probeOptions(this.hass)];
    if (!options.some((o2) => o2.id === now)) {
      options.push({ id: now, name: probe?.name ?? gone });
    }
    return b`<fieldset>
      <legend>${label}</legend>
      <select
        aria-label=${label}
        ?disabled=${this._saving}
        @change=${(ev) => this._draft = { ...this._draft, [kind]: ev.target.value }}
      >
        ${options.map(
      (o2) => b`<option value=${o2.id} .selected=${o2.id === picked}>
            ${o2.id === "" || o2.id === GONE || o2.name === o2.id ? o2.name : `${o2.name} (${o2.id})`}
          </option>`
    )}
      </select>
    </fieldset>`;
  }
  /** Ce qui change vraiment ; `null` : rien. Une sonde laissée telle quelle n'est pas envoyée. */
  _changes() {
    const { probes } = this.analysis;
    const out = {};
    for (const kind of ["outdoor", "water"]) {
      const picked = this._draft[kind];
      if (probes && picked !== void 0 && picked !== valueOf(probes[kind])) {
        out[kind] = picked === "" ? null : picked;
      }
    }
    return Object.keys(out).length > 0 ? out : null;
  }
  async _save() {
    const { hass } = this;
    const changes = this._changes();
    if (!hass || !changes || this._saving || this.busy) {
      return;
    }
    this._saving = true;
    this._problem = null;
    try {
      await saveProbes(hass, { ...scopeOf(this.analysis), ...changes });
      this.saved?.();
    } catch (err) {
      this._problem = errorKey(err instanceof ScheduleCommandError ? err.code : "unknown");
    } finally {
      this._saving = false;
    }
  }
};
DanfossAllyProbes.styles = [roomHistoryStyles, heatingStyles];
__decorateClass$4([
  n2({ attribute: false })
], DanfossAllyProbes.prototype, "hass", 2);
__decorateClass$4([
  n2({ attribute: false })
], DanfossAllyProbes.prototype, "analysis", 2);
__decorateClass$4([
  n2({ attribute: false })
], DanfossAllyProbes.prototype, "canEdit", 2);
__decorateClass$4([
  n2({ attribute: false })
], DanfossAllyProbes.prototype, "busy", 2);
__decorateClass$4([
  n2({ type: Boolean, reflect: true })
], DanfossAllyProbes.prototype, "dark", 2);
__decorateClass$4([
  n2({ attribute: false })
], DanfossAllyProbes.prototype, "saved", 2);
__decorateClass$4([
  r$1()
], DanfossAllyProbes.prototype, "_draft", 2);
__decorateClass$4([
  r$1()
], DanfossAllyProbes.prototype, "_saving", 2);
__decorateClass$4([
  r$1()
], DanfossAllyProbes.prototype, "_problem", 2);
DanfossAllyProbes = __decorateClass$4([
  customElement("danfoss-ally-probes")
], DanfossAllyProbes);
const PARTS = [
  { cls: "b1", key: "nearly_closed_share", label: "heat_nearly_closed" },
  { cls: "b2", key: "regulating_share", label: "heat_regulating" },
  { cls: "b3", key: "full_open_share", label: "heat_full_open" }
];
function renderCurve(hass, nav, a2, note) {
  const c2 = a2.indicators;
  const text = circuitText(c2.reading);
  const short = c2.short_heads.length;
  const late = c2.late_heads?.length ?? 0;
  const necks = a2.comparisons?.bottlenecks?.places.length ?? 0;
  const excluded = excludedHeads(a2);
  const tone = { water_too_hot: "ample", water_too_hot_by_day: "alert", water_too_cold: "net", imbalance: "alert" };
  return b`
    <div class="reading ${tone[c2.reading] ?? ""}">
      <b>${t$1(hass, text.title)}</b>
      ${t$1(hass, text.text)}
      ${c2.valve_median !== null ? b`<p>
            ${t$1(hass, "heat_curve_figures", {
    n: c2.judged_heads,
    median: openingText(c2.valve_median),
    closed: partText(c2.nearly_closed_share),
    full: partText(c2.full_open_share),
    cold: partText(c2.cold_share)
  })}
          </p>` : A}
      ${renderMorning(hass, a2)}
      ${short > 0 ? b`<p>
            ${t$1(hass, "heat_curve_short", { n: short })}
            <a href=${nav.href(BALANCING_PATH)} @click=${(ev) => nav.navigate(BALANCING_PATH, ev)}
              >${t$1(hass, "heat_curve_to_balancing")}</a
            >
          </p>` : A}
      ${necks > 0 && c2.reading !== "water_too_cold" ? b`<p>
            ${t$1(hass, "heat_curve_necks", { n: necks })}
            <a href=${nav.href(BALANCING_PATH)} @click=${(ev) => nav.navigate(BALANCING_PATH, ev)}
              >${t$1(hass, "heat_curve_to_balancing")}</a
            >
          </p>` : A}
      ${late > 0 ? b`<p>${t$1(hass, "heat_curve_late", { n: late })}</p>` : A}
      ${renderConfidence(hass, c2.confidence, c2.reading === "unknown")}
    </div>
    ${renderSlope(hass, c2.slope)}
    <div class="reading">
      <b>${t$1(hass, "heat_rule_title")}</b>
      <ul>
        <li>${t$1(hass, "heat_rule_order")}</li>
        <li>${t$1(hass, knowsWeather(a2) ? "heat_rule_direction_known" : "heat_rule_direction")}</li>
        <li>${t$1(hass, "heat_rule_step")}</li>
      </ul>
      ${note ? b`<div class="actions">
            <button @click=${note}>${t$1(hass, "jrn_note_curve")}</button>
          </div>` : A}
    </div>
    ${renderDays(hass, a2)}
    ${excluded.length > 0 ? b`<details>
          <summary>
            ${t$1(hass, "heat_excluded_n", { n: c2.excluded.length, total: a2.heads.length })}
          </summary>
          <ul>
            ${excluded.map(
    ({ reason, names }) => b`<li>
                ${t$1(hass, reasonText(reason), { code: reason })} ${names.join(", ")}
              </li>`
  )}
          </ul>
        </details>` : A}
  `;
}
function knowsWeather(a2) {
  return ["water", "outdoor"].every((k2) => a2.indicators.days.some((d2) => d2[k2] != null));
}
function renderMorning(hass, a2) {
  const { morning, reading } = a2.indicators;
  if (!morning) {
    return morning === null && reading === "water_too_hot" ? b`<p>${t$1(hass, "heat_morning_unset")}</p>` : A;
  }
  if (morning.mornings === 0) {
    return b`<p>${t$1(hass, "heat_morning_none", { time: morning.ready_at })}</p>`;
  }
  return b`<p>
    ${t$1(hass, "heat_morning", {
    time: morning.ready_at,
    full: partText(morning.full_open_share),
    cold: partText(morning.cold_share),
    tight: morning.tight_mornings,
    n: morning.mornings
  })}
  </p>`;
}
function renderDays(hass, a2) {
  const days = curveDays(a2);
  if (days.length === 0) {
    return A;
  }
  const degrees = [
    ["outdoor", "heat_col_outdoor"],
    ["water", "heat_col_water"]
  ].filter(([key]) => days.some((d2) => d2.figures?.[key] != null));
  return b`
    <h3>${t$1(hass, "heat_days_title")}</h3>
    <div class="legend">
      ${PARTS.map(
    (p2) => b`<span
          ><svg class="swatch" aria-hidden="true"><rect class=${p2.cls} width="14" height="10"></rect></svg
          >${t$1(hass, p2.label)}</span
        >`
  )}
    </div>
    <div class="table days">
      <table>
        <thead>
          <tr>
            <th scope="col">${t$1(hass, "hist_day")}</th>
            <th scope="col" class="split">${t$1(hass, "heat_col_split")}</th>
            <th scope="col">${t$1(hass, "heat_col_median")}</th>
            <th scope="col">${t$1(hass, "heat_col_cold")}</th>
            ${degrees.map(([, label]) => b`<th scope="col">${t$1(hass, label)}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${days.map(
    ({ day, figures, suspect }) => b`<tr>
              <th scope="row">
                ${dayText(hass, day)}
                ${suspect ? b`<span class="sub suspect">⚠ ${t$1(hass, "heat_suspect")}</span>` : A}
              </th>
              <td class="split">
                ${figures ? renderSplit(figures) : t$1(hass, "hist_unknown")}
              </td>
              <td data-label=${t$1(hass, "heat_col_median")}>
                ${openingText(figures?.valve_median ?? null)}
              </td>
              <td data-label=${t$1(hass, "heat_col_cold")}>${partText(figures?.cold_share ?? null)}</td>
              ${degrees.map(
      ([key, label]) => b`<td data-label=${t$1(hass, label)}>
                  ${degreesText(hass, figures?.[key] ?? null)}
                </td>`
    )}
            </tr>`
  )}
        </tbody>
      </table>
    </div>
    <p class="note">
      ${t$1(hass, "heat_cold_note")} ${degrees.length > 0 ? t$1(hass, "heat_degrees_note") : A}
    </p>
  `;
}
function renderSplit(f2) {
  return b`<div class="bar" aria-hidden="true">
      ${PARTS.map(
    (p2) => (f2[p2.key] ?? 0) > 0 ? b`<i class=${p2.cls} style="flex:${f2[p2.key]} 0 0"></i>` : A
  )}
    </div>
    <span class="sub">${PARTS.map((p2) => partText(f2[p2.key])).join(" · ")}</span>`;
}
var __defProp$3 = Object.defineProperty;
var __getOwnPropDesc$3 = Object.getOwnPropertyDescriptor;
var __decorateClass$3 = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc$3(target, key) : target;
  for (var i3 = decorators.length - 1, decorator; i3 >= 0; i3--)
    if (decorator = decorators[i3])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp$3(target, key, result);
  return result;
};
const BY_HAND$1 = "";
let DanfossAllyHeating = class extends i$1 {
  constructor() {
    super(...arguments);
    this.overview = null;
    this.tab = "balancing";
    this.refreshKey = 0;
    this.dark = false;
    this._draft = null;
    this._problem = null;
    this._saving = false;
    this._rooms = null;
    this._draftOf = null;
    this._dirty = false;
    this._changed = () => {
      this._dirty = true;
      this.requestUpdate();
    };
  }
  /** `hass` change à chaque état de la maison : seuls sa langue et son thème comptent ici. */
  shouldUpdate(changed) {
    if (this._dirty || changed.size > 1 || !changed.has("hass")) {
      return true;
    }
    const old = changed.get("hass");
    return !old || old.language !== this.hass?.language || old.themes?.darkMode !== this.hass?.themes?.darkMode;
  }
  connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated) {
      this._attach();
    }
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    if (this.session.onChange === this._changed) {
      this.session.onChange = void 0;
    }
  }
  _attach() {
    this.session.onChange = this._changed;
    if (this.hass) {
      this.session.update(this.hass, this.overview, this.refreshKey);
    }
  }
  willUpdate(changed) {
    this._dirty = false;
    this.dark = this.hass?.themes?.darkMode ?? globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
    if (["hass", "overview", "refreshKey", "session"].some((k2) => changed.has(k2))) {
      this._attach();
    }
    if (this.session.analysis !== this._draftOf) {
      this._draftOf = this.session.analysis;
      this._draft = null;
      this._problem = null;
    }
  }
  // --- Rendu ---------------------------------------------------------------------------------
  render() {
    const s2 = this.session;
    return b`
      <section>
        <h2>${t$1(this.hass, this.tab === "curve" ? "heat_curve_title" : "heat_bal_title")}</h2>
        <p class="lead">${t$1(this.hass, this.tab === "curve" ? "heat_curve_lead" : "heat_bal_lead")}</p>
        ${s2.circuits ? this._renderFilters() : A}
        ${s2.circuits && s2.choice.circuit === null ? this._renderRooms() : A}
        ${s2.circuits ? this._renderUnresolved() : A}
        ${s2.error !== null && !s2.busy ? this._renderError(s2.error) : A}
        ${s2.busy ? b`<p class="note" role="status">${t$1(this.hass, "heat_loading")}</p>` : A}
        ${s2.analysis ? (
      // Cachée et non retirée : la comparaison choisie et les saisies en cours y restent.
      b`<div class=${s2.busy ? "busy" : ""} aria-busy=${s2.busy} ?hidden=${s2.outdated}>
              ${this._renderAnalysis(s2.analysis)}
            </div>`
    ) : A}
      </section>
    `;
  }
  _renderAnalysis(a2) {
    return b`
      ${this._renderSettings(a2)} ${this._renderSuspects(a2)} ${this._renderLeftOut(a2)}
      ${this.tab === "curve" ? b`${renderCurve(this.hass, this.nav, a2, this._canNote() ? () => noteChange(this, "curve") : null)}
            <danfoss-ally-probes
              .hass=${this.hass}
              .analysis=${a2}
              .dark=${this.dark}
              .canEdit=${this._canNote()}
              .busy=${this.session.busy}
              .saved=${() => this.session.probesChanged()}
              @probes-open=${this._changed}
            ></danfoss-ally-probes>` : b`<danfoss-ally-balancing
            .hass=${this.hass}
            .overview=${this.overview}
            .nav=${this.nav}
            .analysis=${a2}
            .dark=${this.dark}
            .canNote=${this._canNote()}
            .busy=${this.session.busy}
            @volumes-changed=${() => this.session.volumesChanged()}
          ></danfoss-ally-balancing>`}
    `;
  }
  /** Noter un réglage dans le journal (§8.7) est réservé aux administrateurs. */
  _canNote() {
    return this.hass?.user?.is_admin === true;
  }
  _renderError(code) {
    return b`<div class="reading alert" role="alert">
      <b>${t$1(this.hass, "heat_error")}</b>
      ${t$1(this.hass, errorKey(code))}
      <div class="actions">
        <button @click=${() => this.session.retry()}>${t$1(this.hass, "heat_retry")}</button>
      </div>
    </div>`;
  }
  _renderFilters() {
    const { choice, circuits } = this.session;
    return b`
      <div class="filters">
        <select
          aria-label=${t$1(this.hass, "heat_circuit")}
          @change=${(ev) => this._pickCircuit(ev.target.value)}
        >
          ${(circuits ?? []).map(
      (c2) => b`<option value=${c2.id ?? BY_HAND$1} .selected=${c2.id === choice.circuit}>
              ${t$1(this.hass, "heat_circuit_n", {
        name: c2.name ?? t$1(this.hass, "hist_relay"),
        n: c2.rooms.length
      })}
            </option>`
    )}
          <option value=${BY_HAND$1} .selected=${choice.circuit === null}>
            ${t$1(this.hass, "heat_by_hand")}
          </option>
        </select>
        <span class="group" role="group" aria-label=${t$1(this.hass, "hist_period")}>
          ${HEATING_PERIODS.map(
      (days) => b`<button
              aria-pressed=${days === choice.period ? "true" : "false"}
              @click=${() => this._pickPeriod(days)}
            >
              ${t$1(this.hass, "hist_days_n", { n: days })}
            </button>`
    )}
        </span>
      </div>
      ${(circuits ?? []).length === 0 ? b`<p class="note">${t$1(this.hass, "heat_no_relay")}</p>` : A}
    `;
  }
  _pickCircuit(value) {
    this.session.choose({ ...this.session.choice, circuit: value === BY_HAND$1 ? null : value });
  }
  /** Une autre période a d'autres jours : ceux donnés un par un ne valent plus. */
  _pickPeriod(period) {
    if (period !== this.session.choice.period) {
      this.session.choose({ ...this.session.choice, period, days: null });
    }
  }
  /** Pièces liées au relais dont aucune tête n'est reconnue. */
  _renderUnresolved() {
    const circuit = this.session.circuits?.find((c2) => c2.id === this.session.choice.circuit);
    if (!circuit || usable(circuit) && circuit.unresolved_rooms.length === 0) {
      return A;
    }
    const names = circuit.unresolved_rooms.map((r2) => r2.name ?? "?").join(", ");
    return b`<div class=${usable(circuit) ? "note" : "reading alert"}>
      ${usable(circuit) ? t$1(this.hass, "heat_unresolved", { names }) : b`<b>${t$1(this.hass, "heat_no_rooms")}</b>
            ${names ? t$1(this.hass, "heat_unresolved", { names }) : A}
            <div class="actions">
              <button @click=${() => this._pickCircuit(BY_HAND$1)}>
                ${t$1(this.hass, "heat_by_hand")}
              </button>
            </div>`}
    </div>`;
  }
  _renderRooms() {
    const homes = (this.overview?.homes ?? []).filter((h2) => h2.rooms.length > 0);
    const picked = this._rooms ?? new Set(this.session.choice.rooms);
    if (homes.length === 0) {
      return b`<p class="note">${t$1(this.hass, "hist_no_rooms")}</p>`;
    }
    return b`
      <details class="settings" ?open=${this.session.choice.rooms.length === 0}>
        <summary>${t$1(this.hass, "heat_rooms_n", { n: picked.size })}</summary>
        <p class="note">${t$1(this.hass, "heat_rooms_help")}</p>
        ${homes.map(
      (home) => b`<fieldset>
            <legend>${home.name}</legend>
            <div class="choices">
              ${home.rooms.map(
        (room) => b`<label>
                  <input
                    type="checkbox"
                    .checked=${picked.has(room.id)}
                    @change=${() => {
          const now = this._rooms ?? new Set(this.session.choice.rooms);
          this._rooms = toggled(now, room.id);
        }}
                  />
                  ${room.name}
                </label>`
      )}
            </div>
          </fieldset>`
    )}
        <button class="primary" ?disabled=${picked.size === 0} @click=${() => this._applyRooms(picked)}>
          ${t$1(this.hass, "heat_analyse")}
        </button>
      </details>
    `;
  }
  _applyRooms(picked) {
    this._rooms = null;
    this.session.choose({ ...this.session.choice, rooms: [...picked].sort() });
  }
  // --- Jours et heures -------------------------------------------------------------------------
  _currentDraft(a2) {
    const { hours, step } = this.session.choice;
    return this._draft ?? {
      days: new Set(a2.occupancy.days),
      start: hours?.start ?? null,
      end: hours?.end ?? null,
      step,
      ready: readyOf(this.session.choice, a2)
    };
  }
  _renderSettings(a2) {
    const occ = a2.occupancy;
    const known = occ.days.length > 0 && occ.start_hour !== null && occ.end_hour !== null;
    const { calendar, choice } = this.session;
    const draft = this._currentDraft(a2);
    const suspects = /* @__PURE__ */ new Set([
      ...a2.indicators.suspect_days,
      ...a2.indicators.left_out_days.map((d2) => d2.day)
    ]);
    const edit = (change) => {
      this._draft = { ...this._currentDraft(a2), ...change };
    };
    const given = choice.days !== null || choice.exclude.length > 0 || choice.hours !== null;
    return b`
      ${known ? A : b`<div class="reading alert">
            <b>${t$1(this.hass, "heat_no_occupancy")}</b> ${t$1(this.hass, "heat_no_occupancy_help")}
          </div>`}
      <details class="settings" ?open=${!known}>
        <summary>
          ${known ? t$1(this.hass, occ.days.length === 1 ? "heat_window_one" : "heat_window", {
      n: occ.days.length,
      from: dayText(this.hass, occ.days[0]),
      to: dayText(this.hass, occ.days[occ.days.length - 1]),
      start: occ.start_hour,
      end: occ.end_hour
    }) : t$1(this.hass, "heat_settings")}
        </summary>
        <p class="note">
          ${given ? t$1(this.hass, "heat_source_given") : known ? t$1(this.hass, "heat_source_setpoints") : A}
          ${beyondKept(a2.window, choice.period) ? t$1(this.hass, a2.window.step === "hour" ? "heat_kept_hour" : "heat_kept", {
      n: a2.window.recorder_keep_days
    }) : A}
        </p>
        <fieldset>
          <legend>${t$1(this.hass, "heat_days")}</legend>
          <div class="choices">
            ${calendar.map(
      (day) => b`<label>
                <input
                  type="checkbox"
                  .checked=${draft.days.has(day)}
                  @change=${() => edit({ days: toggled(this._currentDraft(a2).days, day) })}
                />
                <span
                  >${dayText(this.hass, day)}
                  ${suspects.has(day) ? b`<span class="mark">⚠ ${t$1(this.hass, "heat_suspect")}</span>` : A}</span
                >
              </label>`
    )}
          </div>
          <button @click=${() => edit({ days: new Set(calendar.filter(isWeekday)) })}>
            ${t$1(this.hass, "heat_weekdays")}
          </button>
        </fieldset>
        <fieldset>
          <legend>${t$1(this.hass, "heat_hours")}</legend>
          <span class="hours">
            ${this._renderHour("heat_from", draft.start, 0, (start) => edit({ start }))}
            ${this._renderHour("heat_to", draft.end, 1, (end) => edit({ end }))}
          </span>
        </fieldset>
        <fieldset>
          <legend>${t$1(this.hass, "heat_ready")}</legend>
          <input
            type="time"
            aria-label=${t$1(this.hass, "heat_ready")}
            .value=${draft.ready ?? ""}
            @change=${(ev) => edit({ ready: readyTime(ev.target.value) })}
          />
          <p class="note">${t$1(this.hass, "heat_ready_help")}
            ${t$1(this.hass, this._readyNote(a2, draft.ready))}</p>
        </fieldset>
        <fieldset>
          <legend>${t$1(this.hass, "heat_step")}</legend>
          <select
            aria-label=${t$1(this.hass, "heat_step")}
            @change=${(ev) => edit({ step: ev.target.value })}
          >
            <option value="15min" .selected=${draft.step === "15min"}>
              ${t$1(this.hass, "heat_step_15min")}
            </option>
            <option value="hour" .selected=${draft.step === "hour"}>
              ${t$1(this.hass, "heat_step_hour")}
            </option>
          </select>
        </fieldset>
        ${this._problem ? b`<p class="problem" role="alert">${t$1(this.hass, this._problem)}</p>` : A}
        <div class="actions">
          <button class="primary" ?disabled=${this._saving || this.session.busy} @click=${() => this._applySettings(a2, draft)}>
            ${t$1(this.hass, "heat_apply")}
          </button>
          ${given ? b`<button
                @click=${() => this.session.choose({ ...choice, days: null, exclude: [], hours: null })}
              >
                ${t$1(this.hass, "heat_auto")}
              </button>` : A}
        </div>
      </details>
    `;
  }
  _renderHour(label, value, first, pick2) {
    return b`<label>
      ${t$1(this.hass, label)}
      <select
        @change=${(ev) => {
      const v2 = ev.target.value;
      pick2(v2 === "" ? null : Number(v2));
    }}
      >
        <option value="" .selected=${value === null}>${t$1(this.hass, "heat_hour_auto")}</option>
        ${Array.from({ length: 24 }, (_2, i3) => i3 + first).map(
      (h2) => b`<option value=${h2} .selected=${h2 === value}>
            ${t$1(this.hass, "heat_hour", { h: h2 })}
          </option>`
    )}
      </select>
    </label>`;
  }
  /** L'heure « prêt à » peut être gardée : par un administrateur, si le fichier est lisible. */
  _keepsReady(a2) {
    return this._canNote() && a2.ready_at !== void 0 && a2.probes !== null;
  }
  /** Ce que devient l'heure affichée : déjà gardée, à garder par « Appliquer », ou pour la visite. */
  _readyNote(a2, ready) {
    if (ready !== null && ready === a2.ready_at) {
      return "heat_ready_kept";
    }
    return this._keepsReady(a2) ? "heat_ready_apply" : "heat_ready_visit";
  }
  async _applySettings(a2, draft) {
    const days = [...draft.days].sort();
    const found = a2.occupancy.hours_source === "setpoints" || this.session.choice.hours !== null;
    const problem = settingsProblem(days, draft.start, draft.end, found);
    this._problem = problem ? `heat_problem_${problem}` : null;
    if (problem || !this.hass || this._saving) {
      return;
    }
    const { start, end, step, ready } = draft;
    const { session } = this;
    if (session.busy) {
      return;
    }
    const asked = () => JSON.stringify({ ...session.choice, ready: void 0 });
    const before = asked();
    const change = ready !== (a2.ready_at ?? null);
    const save = change && this._keepsReady(a2);
    if (save) {
      this._saving = true;
      try {
        await saveProbes(this.hass, { ...scopeOf(a2), ready_at: ready });
      } catch (err) {
        this._problem = errorKey(err instanceof ScheduleCommandError ? err.code : "unknown");
        return;
      } finally {
        this._saving = false;
      }
    }
    const kept = { ready: change && !save ? ready : void 0 };
    if (asked() !== before) {
      session.choose({ ...session.choice, ...kept }, save);
      return;
    }
    session.choose(
      {
        ...chooseDays(session.choice, a2.occupancy, days),
        hours: start === null || end === null ? null : { start, end },
        step,
        ...kept
      },
      save
    );
  }
  _renderSuspects(a2) {
    const days = a2.indicators.suspect_days;
    if (days.length === 0) {
      return A;
    }
    const kept = a2.occupancy.days.filter((d2) => !days.includes(d2));
    return b`<div class="reading alert">
      <b>⚠ ${t$1(this.hass, "heat_suspect_title", {
      days: days.map((d2) => dayText(this.hass, d2)).join(", ")
    })}</b>
      ${t$1(this.hass, "heat_suspect_text")}
      ${kept.length > 0 ? b`<div class="actions">
            <button
              @click=${() => this.session.choose(chooseDays(this.session.choice, a2.occupancy, kept))}
            >
              ${t$1(this.hass, "heat_suspect_exclude")}
            </button>
          </div>` : A}
    </div>`;
  }
  /** Jours écartés d'office : dits, et comptés si l'utilisateur le demande. */
  _renderLeftOut(a2) {
    const days = a2.indicators.left_out_days.map((d2) => d2.day);
    if (days.length === 0) {
      return A;
    }
    const all = [...a2.occupancy.days, ...days];
    return b`<div class="reading">
      <b>${t$1(this.hass, "heat_left_out_title", {
      days: days.map((d2) => dayText(this.hass, d2)).join(", ")
    })}</b>
      ${t$1(this.hass, "heat_left_out_text")}
      <div class="actions">
        <button
          @click=${() => this.session.choose(chooseDays(this.session.choice, a2.occupancy, all))}
        >
          ${t$1(this.hass, "heat_left_out_count")}
        </button>
      </div>
    </div>`;
  }
};
DanfossAllyHeating.styles = [roomHistoryStyles, heatingStyles];
__decorateClass$3([
  n2({ attribute: false })
], DanfossAllyHeating.prototype, "hass", 2);
__decorateClass$3([
  n2({ attribute: false })
], DanfossAllyHeating.prototype, "overview", 2);
__decorateClass$3([
  n2({ attribute: false })
], DanfossAllyHeating.prototype, "session", 2);
__decorateClass$3([
  n2({ attribute: false })
], DanfossAllyHeating.prototype, "nav", 2);
__decorateClass$3([
  n2({ attribute: false })
], DanfossAllyHeating.prototype, "tab", 2);
__decorateClass$3([
  n2({ attribute: false })
], DanfossAllyHeating.prototype, "refreshKey", 2);
__decorateClass$3([
  n2({ type: Boolean, reflect: true })
], DanfossAllyHeating.prototype, "dark", 2);
__decorateClass$3([
  r$1()
], DanfossAllyHeating.prototype, "_draft", 2);
__decorateClass$3([
  r$1()
], DanfossAllyHeating.prototype, "_problem", 2);
__decorateClass$3([
  r$1()
], DanfossAllyHeating.prototype, "_saving", 2);
__decorateClass$3([
  r$1()
], DanfossAllyHeating.prototype, "_rooms", 2);
DanfossAllyHeating = __decorateClass$3([
  customElement("danfoss-ally-heating")
], DanfossAllyHeating);
function toggled(set, item) {
  const out = new Set(set);
  if (!out.delete(item)) {
    out.add(item);
  }
  return out;
}
/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
const t = { ATTRIBUTE: 1, PROPERTY: 3, BOOLEAN_ATTRIBUTE: 4 }, e = (t2) => (...e2) => ({ _$litDirective$: t2, values: e2 });
class i2 {
  constructor(t2) {
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  _$AT(t2, e2, i3) {
    this._$Ct = t2, this._$AM = e2, this._$Ci = i3;
  }
  _$AS(t2, e2) {
    return this.update(t2, e2);
  }
  update(t2, e2) {
    return this.render(...e2);
  }
}
/**
 * @license
 * Copyright 2020 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
const r = (o2) => void 0 === o2.strings, m = {}, p$1 = (o2, t2 = m) => o2._$AH = t2;
/**
 * @license
 * Copyright 2020 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
const l = e(class extends i2 {
  constructor(r$12) {
    if (super(r$12), r$12.type !== t.PROPERTY && r$12.type !== t.ATTRIBUTE && r$12.type !== t.BOOLEAN_ATTRIBUTE) throw Error("The `live` directive is not allowed on child or event bindings");
    if (!r(r$12)) throw Error("`live` bindings can only contain a single expression");
  }
  render(r2) {
    return r2;
  }
  update(i3, [t$12]) {
    if (t$12 === E || t$12 === A) return t$12;
    const o2 = i3.element, l2 = i3.name;
    if (i3.type === t.PROPERTY) {
      if (t$12 === o2[l2]) return E;
    } else if (i3.type === t.BOOLEAN_ATTRIBUTE) {
      if (!!t$12 === o2.hasAttribute(l2)) return E;
    } else if (i3.type === t.ATTRIBUTE && o2.getAttribute(l2) === t$12 + "") return E;
    return p$1(i3), t$12;
  }
});
const NB$1 = " ";
function comparisonTitle(hass, { places }) {
  return places.length === 1 ? t$1(hass, "heat_cmp_inside", { room: places[0].name }) : places.map((p2) => p2.name).join(" ↔ ");
}
const READING = {
  uneven: "jrn_cmp_uneven",
  no_spare: "jrn_cmp_no_spare",
  short_alike: "jrn_cmp_short_alike",
  harmless: "jrn_cmp_harmless",
  even: "jrn_cmp_even",
  all_open: "jrn_cmp_all_open",
  not_confirmed: "jrn_cmp_not_confirmed",
  setpoints_differ: "jrn_cmp_setpoints",
  unknown: "jrn_cmp_unknown"
};
function nameOf({ places }, key) {
  return typeof key === "number" ? places[key]?.name ?? "?" : places.flatMap((p2) => p2.heads).find((h2) => h2.head_id === key)?.name ?? "?";
}
function findingText(hass, same2, side) {
  const reading = t$1(hass, READING[side.reading] ?? "jrn_cmp_unknown");
  return side.favoured === null || side.short === null ? reading : t$1(hass, "jrn_cmp_who", {
    reading,
    a: nameOf(same2, side.favoured),
    b: nameOf(same2, side.short)
  });
}
function sameRows({ pair, before, after }, metric) {
  const items = (before ?? after)?.items ?? [];
  const keys = pair ?? items.map((i3) => i3.key);
  const value = (side, key) => side?.items.find((i3) => i3.key === key)?.[metric] ?? null;
  const rows = keys.map((key) => ({
    key,
    before: value(before, key),
    after: value(after, key)
  }));
  if (before?.difference || after?.difference) {
    rows.push({
      key: null,
      before: before?.difference?.[metric] ?? null,
      after: after?.difference?.[metric] ?? null
    });
  }
  return rows;
}
const signed = (hass, metric, value) => {
  if (value === null) {
    return "–";
  }
  if (metric !== "valve_mean") {
    return gapText(hass, Math.round(value * 10) / 10 + 0);
  }
  const points = Math.round(value);
  const sign = points > 0 ? "+" : points < 0 ? "−" : "";
  return `${sign}${numberText(hass, Math.abs(points), 0)}${NB$1}${t$1(hass, "jrn_points")}`;
};
function valueText$1(hass, metric, row, value) {
  if (row.key === null) {
    return signed(hass, metric, value);
  }
  return metric === "valve_mean" ? openingText(value) : metric === "gap" ? signed(hass, metric, value) : degreesText(hass, value);
}
const LABEL = {
  valve_mean: "jrn_cmp_valve",
  gap: "jrn_cmp_gap",
  head_temperature: "jrn_cmp_own"
};
function renderTable(hass, same2) {
  const byHead = same2.before?.by_head || same2.after?.by_head;
  const metrics = ["valve_mean", "gap", ...byHead ? ["head_temperature"] : []];
  return b`<div class="table compare">
    <table>
      <thead>
        <tr>
          <td></td>
          ${["jrn_before", "jrn_after", "jrn_difference"].map(
    (key) => b`<th scope="col">${t$1(hass, key)}</th>`
  )}
        </tr>
      </thead>
      ${metrics.map(
    (metric) => b`<tbody>
          <tr>
            <th scope="rowgroup" colspan="4" class="metric">${t$1(hass, LABEL[metric])}</th>
          </tr>
          ${sameRows(same2, metric).map(
      (row) => b`<tr class=${row.key === null ? "between" : ""}>
              <th scope="row">
                ${row.key === null ? t$1(hass, "jrn_cmp_between") : nameOf(same2, row.key)}
              </th>
              <td>${valueText$1(hass, metric, row, row.before)}</td>
              <td>${valueText$1(hass, metric, row, row.after)}</td>
              <td>
                ${signed(
        hass,
        metric,
        row.before === null || row.after === null ? null : row.after - row.before
      )}
              </td>
            </tr>`
    )}
        </tbody>`
  )}
    </table>
  </div>`;
}
function renderFinding(hass, same2) {
  const { before, after, status, confidence } = same2;
  const one = before && findingText(hass, same2, before);
  const two = after && findingText(hass, same2, after);
  if (status === "unknown") {
    const early = confidence.reasons.includes("too_early") && !confidence.reasons.includes("before_unknown");
    return b`<div class="reading">
      <b>${t$1(hass, early ? "jrn_early" : "jrn_unknown")}</b>
      ${one && !two ? t$1(hass, "jrn_cmp_before_only", { before: one }) : A}
      <ul>
        ${confidence.reasons.map(
      (r2) => b`<li>
            ${t$1(hass, r2 === "too_early" ? "jrn_cmp_early" : reasonText(r2), { code: r2 })}
          </li>`
    )}
      </ul>
    </div>`;
  }
  const sentence = one === two ? t$1(hass, "jrn_cmp_same", { reading: one ?? "?" }) : t$1(hass, "jrn_cmp_changed", { before: one ?? "?", after: two ?? "?" });
  const alone = status === "comparable";
  return b`<div class="reading ${alone ? "ample" : "alert"}">
    ${alone ? A : b`<b>${t$1(hass, "jrn_mixed")}</b>`} ${sentence}
    ${renderConfidence(hass, confidence)}
  </div>`;
}
function renderSame(hass, same2) {
  const { pair, left_out: left } = same2;
  const shown = same2.before ?? same2.after;
  return b`
    ${renderFinding(hass, same2)}
    ${shown ? b`${renderTable(hass, same2)}
          <p class="note">
            ${t$1(hass, "jrn_cmp_note")}
            ${pair && shown.difference ? t$1(hass, "jrn_cmp_sign", { a: nameOf(same2, pair[0]), b: nameOf(same2, pair[1]) }) : A}
            ${left.length > 0 ? t$1(hass, "jrn_cmp_left_out", { names: left.map((h2) => nameOf(same2, h2)).join(", ") }) : A}
          </p>` : A}
  `;
}
const NB = " ";
function valueText(hass, row, value) {
  switch (row.format) {
    case "degrees":
      return degreesText(hass, value);
    case "opening":
      return openingText(value);
    case "part":
      return partText(value);
    case "rise":
      return numberText(hass, value);
    default:
      return numberText(hass, value, 0);
  }
}
function changeText(hass, row) {
  const { change, format } = row;
  if (change === null) {
    return "–";
  }
  if (format === "degrees") {
    return gapText(hass, Math.round(change * 10) / 10 + 0);
  }
  const digits = format === "rise" ? 1 : 0;
  const scale = 10 ** digits;
  const value = Math.round((format === "part" ? change * 100 : change) * scale) / scale;
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  const unit = format === "count" || format === "rise" ? "" : `${NB}${t$1(hass, "jrn_points")}`;
  return `${sign}${numberText(hass, Math.abs(value), digits)}${unit}`;
}
const oneStop = (sentence) => sentence.replace(/\.\.$/, ".");
function readingKey(kind, side) {
  return kind === "radiator" ? headText(side.head ?? { reading: "unknown" }) : circuitText(side.circuit.reading).title;
}
function waitingHelps(c2) {
  return !c2.confidence.reasons.includes("before_unknown") && c2.before.head?.reading !== "not_heated";
}
function renderHeadline(hass, kind, c2, others) {
  if (c2.status === "unknown") {
    const own = (side) => (kind === "radiator" ? side?.head : side?.circuit)?.confidence.reasons ?? [];
    const why = [...c2.confidence.reasons];
    if (why.includes("before_unknown")) {
      why.push(...own(c2.before));
    }
    if (why.includes("after_unknown")) {
      why.push(...own(c2.after));
    }
    return b`<div class="reading">
      <b>${t$1(hass, c2.confidence.reasons.includes("too_early") && waitingHelps(c2) ? "jrn_early" : "jrn_unknown")}</b>
      <ul>
        ${[...new Set(why)].map((r2) => b`<li>${t$1(hass, reasonText(r2), { code: r2 })}</li>`)}
      </ul>
    </div>`;
  }
  const one = t$1(hass, readingKey(kind, c2.before)).replace(/\.$/, "");
  const two = t$1(hass, readingKey(kind, c2.after)).replace(/\.$/, "");
  const sentence = one === two ? t$1(hass, "jrn_same", { reading: one }) : t$1(hass, "jrn_changed", { before: one, after: two });
  const alone = c2.status === "comparable";
  return b`<div class="reading ${alone ? "ample" : "alert"}">
    <b>${alone ? sentence : t$1(hass, "jrn_mixed")}</b>
    ${alone ? t$1(hass, kind === "radiator" ? "jrn_witness" : "jrn_no_witness") : b`${t$1(hass, "jrn_mixed_text")}
          <ul>
            ${others.map((other) => b`<li>${other}</li>`)}
          </ul>
          <p>${sentence}</p>`}
    ${renderConfidence(hass, c2.confidence)}
  </div>`;
}
function daysTold(side, exclude) {
  const byHand = exclude.filter((d2) => side.first_day <= d2 && d2 <= side.last_day);
  return [
    ["jrn_left_out", side.left_out_days],
    ["jrn_by_user", byHand],
    ["jrn_suspect", side.circuit.suspect_days]
  ].filter(([, days]) => days.length > 0);
}
function renderSide(hass, label, side, exclude) {
  const days = side?.days ?? [];
  return b`<li>
    <b>${t$1(hass, label)}</b>
    ${side && days.length > 0 && side.start_hour !== null && side.end_hour !== null ? t$1(hass, days.length === 1 ? "jrn_side_one" : "jrn_side", {
    n: days.length,
    from: dayText(hass, days[0]),
    to: dayText(hass, days[days.length - 1]),
    start: side.start_hour,
    end: side.end_hour
  }) : t$1(hass, side ? "jrn_side_none" : "jrn_side_empty")}
    ${side ? daysTold(side, exclude).map(
    ([key, told]) => b`<span class="sub"
        >${oneStop(t$1(hass, key, { days: told.map((d2) => dayText(hass, d2)).join(", ") }))}</span
      >`
  ) : A}
  </li>`;
}
function renderRows(hass, title, rows) {
  return b`
    <h3>${t$1(hass, title)}</h3>
    <div class="table compare">
      <table>
        <thead>
          <tr>
            <td></td>
            ${["jrn_before", "jrn_after", "jrn_difference"].map(
    (key) => b`<th scope="col">${t$1(hass, key)}</th>`
  )}
          </tr>
        </thead>
        <tbody>
          ${rows.map(
    (row) => b`<tr>
              <th scope="row">${t$1(hass, row.label)}</th>
              <td>${valueText(hass, row, row.before)}</td>
              <td>${valueText(hass, row, row.after)}</td>
              <td>${changeText(hass, row)}</td>
            </tr>`
  )}
        </tbody>
      </table>
    </div>
  `;
}
function renderComparison(hass, { kind, exclude_days: exclude }, c2, others) {
  const { before, after } = c2;
  const head = kind === "radiator" ? comparisonRows("head", before, after) : [];
  const circuit = comparisonRows("circuit", before, after);
  return b`
    ${renderHeadline(hass, kind, c2, others)}
    <p class="weather"><b>${t$1(hass, "jrn_weather")}</b> ${t$1(hass, "jrn_weather_text")}</p>
    <ul class="sides">
      ${renderSide(hass, "jrn_before", before, exclude)}
      ${renderSide(hass, "jrn_after", after, exclude)}
    </ul>
    <p class="note">
      ${t$1(hass, "jrn_day_itself")}
      ${c2.cut ? t$1(hass, "jrn_cut") : A}
      ${c2.more_until && waitingHelps(c2) ? oneStop(t$1(hass, "jrn_more", { day: dayText(hass, c2.more_until) })) : A}
      ${c2.step === "hour" ? t$1(hass, "jrn_hourly", { n: c2.recorder_keep_days }) : A}
    </p>
    ${c2.comparison ? b`<h3>${t$1(hass, "jrn_cmp_title", { what: comparisonTitle(hass, c2.comparison) })}</h3>
          ${c2.comparison.step === "hour" && c2.step !== "hour" ? b`<p class="note">${t$1(hass, "jrn_hourly", { n: c2.recorder_keep_days })}</p>` : A}
          ${renderSame(hass, c2.comparison)}` : A}
    ${head.length > 0 ? renderRows(hass, "jrn_table_head", head) : A}
    ${circuit.length > 0 ? renderRows(hass, kind === "radiator" ? "jrn_table_witness" : "jrn_table_circuit", circuit) : A}
  `;
}
var __defProp$2 = Object.defineProperty;
var __getOwnPropDesc$2 = Object.getOwnPropertyDescriptor;
var __decorateClass$2 = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc$2(target, key) : target;
  for (var i3 = decorators.length - 1, decorator; i3 >= 0; i3--)
    if (decorator = decorators[i3])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp$2(target, key, result);
  return result;
};
const BY_HAND = "";
let DanfossAllyJournal = class extends i$1 {
  constructor() {
    super(...arguments);
    this.overview = null;
    this.rooms = [];
    this.refreshKey = 0;
    this.dark = false;
    this._excluded = null;
    this._excludedOf = null;
    this._dirty = false;
    this._changed = () => {
      this._dirty = true;
      this.requestUpdate();
    };
  }
  /** `hass` change à chaque état de la maison : seuls langue, thème et droits comptent ici. */
  shouldUpdate(changed) {
    if (this._dirty || changed.size !== 1 || !changed.has("hass")) {
      return true;
    }
    const old = changed.get("hass");
    return !old || old.language !== this.hass?.language || old.themes?.darkMode !== this.hass?.themes?.darkMode || old.user?.is_admin !== this.hass?.user?.is_admin;
  }
  connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated) {
      this._attach();
    }
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    if (this.session.onChange === this._changed) {
      this.session.onChange = void 0;
    }
  }
  _attach() {
    this.session.onChange = this._changed;
    if (this.hass) {
      this.session.update(this.hass, this.refreshKey);
    }
  }
  willUpdate(changed) {
    this._dirty = false;
    this.dark = this.hass?.themes?.darkMode ?? globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
    if (["hass", "refreshKey", "session"].some((k2) => changed.has(k2))) {
      this._attach();
    }
    if (this.session.comparison !== this._excludedOf) {
      this._excludedOf = this.session.comparison;
      this._excluded = null;
    }
    if (this.session.draft) {
      this.session.draft = withTargets(this.session.draft, this.heating);
    }
  }
  get _admin() {
    return this.hass?.user?.is_admin === true;
  }
  // --- Rendu -----------------------------------------------------------------------------------
  render() {
    const s2 = this.session;
    return b`
      <section>
        <h2>${t$1(this.hass, "jrn_title")}</h2>
        <p class="lead">${t$1(this.hass, "jrn_lead")}</p>
        ${s2.error !== null ? this._renderError("jrn_error", s2.error, () => void s2.load()) : s2.changes === null ? b`<p class="note" role="status">${t$1(this.hass, "loading")}</p>` : A}
        ${this._admin ? this._renderEditor() : b`<p class="note">${t$1(this.hass, "jrn_admin")}</p>`}
        ${this._renderWriteError(null)}
        ${s2.changes?.length === 0 ? b`<p class="note">${t$1(this.hass, "jrn_empty")}</p>` : A}
        <ol class="changes">
          ${(s2.changes ?? []).map((change) => this._renderChange(change))}
        </ol>
      </section>
    `;
  }
  /** Refus d'une écriture, à côté du bouton qui l'a demandée. */
  _renderWriteError(at) {
    const { writeError, writeErrorAt } = this.session;
    return writeError !== null && writeErrorAt === at ? b`<p class="problem" role="alert">
          ${t$1(this.hass, "jrn_write_error")} ${t$1(this.hass, errorKey(writeError))}
        </p>` : A;
  }
  _renderError(title, code, retry) {
    return b`<div class="reading alert" role="alert">
      <b>${t$1(this.hass, title)}</b> ${t$1(this.hass, errorKey(code))}
      <div class="actions"><button @click=${retry}>${t$1(this.hass, "heat_retry")}</button></div>
    </div>`;
  }
  /** Objet du réglage, au nom qu'il portait le jour de la saisie. */
  _object(change) {
    const circuit = change.circuit_name ?? t$1(this.hass, change.circuit === null ? "jrn_by_hand" : "hist_relay");
    return change.kind === "radiator" ? change.head_name ?? "?" : t$1(this.hass, "jrn_curve_of", { circuit });
  }
  _when(change) {
    return new Intl.DateTimeFormat(language(this.hass), {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(new Date(change.at));
  }
  _values(change) {
    return `${change.value_before || t$1(this.hass, "jrn_not_noted")} → ${change.value_after}`;
  }
  _renderChange(change) {
    const s2 = this.session;
    const open = s2.open === change.id;
    const named = this._object(change);
    const about = (key) => `${t$1(this.hass, key)} – ${named}, ${this._when(change)}`;
    return b`<li>
      <p class="when">${this._when(change)}</p>
      <p class="object">${named}</p>
      <p class="values">${this._values(change)}</p>
      ${change.kind === "radiator" && change.circuit_name ? b`<p class="note">${t$1(this.hass, "jrn_circuit_of", { circuit: change.circuit_name })}</p>` : A}
      ${change.comparison ? b`<p class="note">
            ${t$1(this.hass, "jrn_cmp_from", { what: comparisonTitle(this.hass, change.comparison) })}
          </p>` : A}
      ${change.note ? b`<p class="text">${change.note}</p>` : A}
      <div class="actions">
        <button
          aria-expanded=${open ? "true" : "false"}
          aria-label=${about(open ? "jrn_close" : "jrn_compare")}
          @click=${() => s2.toggle(change.id)}
        >
          ${t$1(this.hass, open ? "jrn_close" : "jrn_compare")}
        </button>
        ${this._admin ? b`<button
                aria-label=${about("jrn_edit")}
                ?disabled=${s2.saving}
                @click=${() => this._edit(change)}
              >
                ${t$1(this.hass, "jrn_edit")}
              </button>
              <button
                aria-label=${about("jrn_delete")}
                ?disabled=${s2.saving}
                @click=${() => this._delete(change)}
              >
                ${t$1(this.hass, "jrn_delete")}
              </button>` : A}
      </div>
      ${this._renderWriteError(`delete:${change.id}`)}
      ${open ? this._renderOpen(change) : A}
    </li>`;
  }
  _renderOpen(change) {
    const s2 = this.session;
    if (s2.comparisonError !== null) {
      return this._renderError("jrn_compare_error", s2.comparisonError, () => s2.retryComparison());
    }
    const c2 = s2.comparison;
    if (!c2) {
      return b`<p class="note" role="status">${t$1(this.hass, "heat_loading")}</p>`;
    }
    const others = (s2.changes ?? []).filter((o2) => c2.other_changes.includes(o2.id)).map((o2) => `${this._when(o2)} – ${this._object(o2)}, ${this._values(o2)}`);
    return b`<div class="comparison">
      ${renderComparison(this.hass, change, c2, others)}
      ${this._admin ? this._renderDays(change, c2) : A}
    </div>`;
  }
  /** Jours à écarter à la main : congés pendant lesquels les consignes n'ont pas été baissées. */
  _renderDays(change, c2) {
    const days = [
      .../* @__PURE__ */ new Set([...c2.before.days, ...c2.after?.days ?? [], ...change.exclude_days])
    ].sort();
    if (days.length === 0) {
      return A;
    }
    const excluded = this._excluded ?? new Set(change.exclude_days);
    return b`<details class="settings">
      <summary>${t$1(this.hass, "jrn_days")}</summary>
      <p class="note">${t$1(this.hass, "jrn_days_help")}</p>
      <div class="choices">
        ${days.map(
      (day) => b`<label>
            <input
              type="checkbox"
              .checked=${!excluded.has(day)}
              @change=${() => {
        const next = new Set(this._excluded ?? change.exclude_days);
        if (!next.delete(day)) {
          next.add(day);
        }
        this._excluded = next;
        this.requestUpdate();
      }}
            />
            ${dayText(this.hass, day)}
          </label>`
    )}
      </div>
      <button
        class="primary"
        ?disabled=${this._excluded === null || this.session.saving}
        @click=${() => void this.session.put({
      ...editDraft(change),
      id: change.id,
      exclude: [...excluded].sort()
    })}
      >
        ${t$1(this.hass, "heat_apply")}
      </button>
      ${this._renderWriteError(`days:${change.id}`)}
    </details>`;
  }
  _delete(change) {
    const question = t$1(this.hass, "jrn_confirm_delete", {
      what: this._object(change),
      when: this._when(change)
    });
    if (typeof globalThis.confirm === "function" && globalThis.confirm(question)) {
      void this.session.remove(change.id);
    }
  }
  // --- Saisie ------------------------------------------------------------------------------------
  _edit(change) {
    this.session.edit(editDraft(change));
    void this.updateComplete.then(
      () => this.renderRoot.querySelector("form")?.scrollIntoView({ block: "nearest" })
    );
  }
  _new() {
    const draft = newDraft(this.session.changes ?? [], this.heating);
    const circuits = usableCircuits(this.session.circuits);
    if (draft.circuit === null && !draft.targets) {
      draft.circuit = circuits[0]?.id ?? null;
    }
    this.session.edit(draft);
  }
  _set(change) {
    const { draft } = this.session;
    if (draft) {
      this.session.edit(changeDraft(this.session.changes ?? [], draft, change));
    }
  }
  _renderEditor() {
    const s2 = this.session;
    const { draft } = s2;
    if (!draft) {
      return b`<div class="actions">
        <button class="primary" ?disabled=${s2.changes === null} @click=${() => this._new()}>
          ${t$1(this.hass, "jrn_new")}
        </button>
      </div>`;
    }
    const heads = radiators(draft, s2.circuits, this.overview, this.rooms);
    const old = s2.changes?.find((c2) => c2.id === draft.id);
    if (draft.head && !heads.some((h2) => h2.id === draft.head)) {
      heads.unshift({ id: draft.head, name: old?.head_name ?? "?" });
    }
    const text = (ev) => ev.target.value;
    return b`<form
      @submit=${(ev) => {
      ev.preventDefault();
      void s2.save();
    }}
    >
      <h3>${t$1(this.hass, draft.id ? "jrn_form_edit" : "jrn_form_new")}</h3>
      <fieldset class="all" ?disabled=${s2.saving}>
      <p class="note">${t$1(this.hass, "jrn_form_help")}</p>
      <fieldset>
        <legend>${t$1(this.hass, "jrn_what")}</legend>
        <div class="kinds">
          ${["radiator", "curve"].map(
      (kind) => b`<label>
              <input
                type="radio"
                name="kind"
                .checked=${draft.kind === kind}
                @change=${() => this._set({ kind })}
              />
              ${t$1(this.hass, `jrn_kind_${kind}`)}
            </label>`
    )}
        </div>
      </fieldset>
      <div class="fields">
        ${this._renderCircuit(draft, old)}
        ${draft.kind === "radiator" ? b`<label>
              ${t$1(this.hass, "heat_col_radiator")}
              <select @change=${(ev) => this._set({ head: text(ev) || null })}>
                <option value="" .selected=${!draft.head}>${t$1(this.hass, "jrn_pick")}</option>
                ${heads.map(
      (h2) => b`<option value=${h2.id} .selected=${h2.id === draft.head}>
                    ${h2.name}
                  </option>`
    )}
              </select>
            </label>` : A}
        <label>
          ${t$1(this.hass, "jrn_when")}
          <input
            type="datetime-local"
            .value=${// Champ incomplet : y réécrire « vide » effacerait toute la date.
    draft.when ? l(draft.when) : E}
            @change=${(ev) => this._set({ when: text(ev) })}
          />
        </label>
        <label>
          ${t$1(this.hass, "jrn_value_before")}
          <input
            type="text"
            maxlength="60"
            placeholder=${t$1(this.hass, draft.kind === "radiator" ? "jrn_example_turns" : "jrn_example_slope")}
            .value=${draft.before}
            @input=${(ev) => this._set({ before: text(ev) })}
          />
        </label>
        <label>
          ${t$1(this.hass, "jrn_value_after")}
          <input
            type="text"
            maxlength="60"
            .value=${draft.after}
            @input=${(ev) => this._set({ after: text(ev) })}
          />
        </label>
        <label class="wide">
          ${t$1(this.hass, "jrn_note")}
          <textarea
            rows="2"
            maxlength="2000"
            .value=${draft.note}
            @input=${(ev) => this._set({ note: text(ev) })}
          ></textarea>
        </label>
      </div>
      ${draft.comparison && draft.kind === "radiator" && draft.head ? b`<p class="note" role="status">
            ${t$1(this.hass, linked(draft) ? "jrn_cmp_linked" : "jrn_cmp_not_linked", {
      what: comparisonTitle(this.hass, draft.comparison)
    })}
          </p>` : A}
      ${s2.problem ? b`<p class="problem" role="alert">${t$1(this.hass, s2.problem)}</p>` : A}
      <div class="actions">
        <button class="primary" type="submit" ?disabled=${s2.saving}>
          ${t$1(this.hass, "jrn_save")}
        </button>
        <button type="button" @click=${() => s2.edit(null)}>${t$1(this.hass, "jrn_cancel")}</button>
      </div>
      </fieldset>
    </form>`;
  }
  /** Circuit d'un relais, ou les pièces choisies à la main dans l'onglet « Équilibrage ». */
  _renderCircuit(draft, old) {
    const circuits = usableCircuits(this.session.circuits).map((c2) => ({
      id: c2.id,
      name: c2.name ?? t$1(this.hass, "hist_relay")
    }));
    if (draft.circuit !== null && !circuits.some((c2) => c2.id === draft.circuit)) {
      circuits.unshift({ id: draft.circuit, name: old?.circuit_name ?? "?" });
    }
    const targets = draft.targets ?? this.heating.request()?.targets ?? null;
    if (circuits.length === 0 && !targets) {
      return b`<p class="note wide">${t$1(this.hass, "jrn_no_circuit")}</p>`;
    }
    return b`<label>
      ${t$1(this.hass, "heat_circuit")}
      <select
        @change=${(ev) => {
      const id = ev.target.value;
      this._set({ circuit: id === BY_HAND ? null : id, targets: id === BY_HAND ? targets : null, head: null });
    }}
      >
        ${circuits.map(
      (c2) => b`<option value=${c2.id} .selected=${c2.id === draft.circuit}>${c2.name}</option>`
    )}
        ${targets ? b`<option value=${BY_HAND} .selected=${draft.circuit === null}>
              ${t$1(this.hass, "heat_rooms_n", { n: targets.length })}
            </option>` : A}
      </select>
    </label>`;
  }
};
DanfossAllyJournal.styles = [
  roomHistoryStyles,
  heatingStyles,
  i$4`
      form {
        margin: 12px 0;
        padding: 4px 14px 14px;
        border: 1px solid var(--axis);
        border-radius: 8px;
      }
      form h3 {
        margin-top: 10px;
        font-size: 1rem;
        color: var(--ink);
      }
      form .all {
        margin: 0;
      }
      form legend {
        padding-top: 8px;
        font-size: max(12px, 0.85rem);
        font-weight: 400;
      }
      .kinds {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 20px;
      }
      .kinds label {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-height: 36px;
      }
      .fields {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
        gap: 12px;
        margin-bottom: 12px;
        font-size: max(12px, 0.85rem);
      }
      .fields label {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .fields .wide {
        grid-column: 1 / -1;
      }
      .fields input,
      .fields select,
      textarea {
        box-sizing: border-box;
        width: 100%;
        min-height: 40px;
        padding: 6px 10px;
        border: 1px solid var(--axis);
        border-radius: 8px;
        background: var(--surface);
        color: var(--ink);
        color-scheme: light;
        /* 16 px : sinon Safari agrandit la page quand on entre dans le champ. */
        font: inherit;
        font-size: 1rem;
      }
      :host([dark]) .fields input,
      :host([dark]) textarea {
        color-scheme: dark;
      }
      .changes {
        margin: 12px 0 0;
        padding: 0;
        list-style: none;
      }
      .changes > li {
        padding: 14px 0;
        border-top: 1px solid var(--grid);
      }
      .changes p {
        margin: 0 0 2px;
      }
      .when {
        color: var(--ink2);
        font-size: max(12px, 0.8rem);
      }
      .object {
        font-weight: 600;
      }
      .text {
        font-size: 0.9rem;
        white-space: pre-line;
        overflow-wrap: anywhere;
      }
      .values {
        overflow-wrap: anywhere;
      }
      .changes .actions {
        margin-top: 8px;
      }
      .comparison .weather {
        margin: 12px 0;
        font-size: 0.9rem;
        line-height: 1.45;
      }
      .sides {
        margin: 0 0 4px;
        padding: 0;
        font-size: 0.9rem;
        line-height: 1.5;
        list-style: none;
      }
      .sides b {
        display: inline-block;
        min-width: 4em;
      }
      /* Colonnes au même endroit dans les deux tableaux. */
      .compare table {
        table-layout: fixed;
      }
      .compare thead td {
        width: 43%;
      }
      .compare .metric {
        padding-top: 12px;
        font-weight: 600;
        text-align: left;
      }
      .compare .between > * {
        font-weight: 600;
      }
      /* Doigt : 44 px au moins, comme sur les autres pages. */
      @media (max-width: 600px), (pointer: coarse) {
        .kinds label,
        .fields input,
        .fields select,
        textarea {
          min-height: 44px;
        }
      }
      @media (max-width: 480px) {
        .compare th,
        .compare td {
          padding: 6px 3px;
          font-size: max(12px, 0.85rem);
          white-space: normal;
        }
        .compare thead td {
          width: 37%;
        }
      }
    `
];
__decorateClass$2([
  n2({ attribute: false })
], DanfossAllyJournal.prototype, "hass", 2);
__decorateClass$2([
  n2({ attribute: false })
], DanfossAllyJournal.prototype, "overview", 2);
__decorateClass$2([
  n2({ attribute: false })
], DanfossAllyJournal.prototype, "rooms", 2);
__decorateClass$2([
  n2({ attribute: false })
], DanfossAllyJournal.prototype, "session", 2);
__decorateClass$2([
  n2({ attribute: false })
], DanfossAllyJournal.prototype, "heating", 2);
__decorateClass$2([
  n2({ attribute: false })
], DanfossAllyJournal.prototype, "refreshKey", 2);
__decorateClass$2([
  n2({ type: Boolean, reflect: true })
], DanfossAllyJournal.prototype, "dark", 2);
DanfossAllyJournal = __decorateClass$2([
  customElement("danfoss-ally-journal")
], DanfossAllyJournal);
const codeOf$1 = (err) => err instanceof ScheduleCommandError ? err.code : "unknown";
const subject = (r2) => JSON.stringify([r2.circuit, r2.targets]);
class HeatingSession {
  constructor() {
    this.choice = { ...DEFAULT_CHOICE, ready: browserReady() };
    this.circuits = null;
    this.analysis = null;
    this.error = null;
    this.busy = false;
    this.calendar = [];
    this._overview = null;
    this._refreshKey = 0;
    this._circuitsKey = null;
    this._doneKey = "";
    this._volumes = 0;
    this._subject = "";
    this._answered = "";
    this._running = false;
  }
  /** L'onglet donne ce qu'il a reçu du panneau ; ne relit que si quelque chose a changé. */
  update(hass, overview, refreshKey) {
    this._hass = hass;
    this._overview = overview;
    this._refreshKey = refreshKey;
    void this._pump();
  }
  /** `saved` : Home Assistant garde autre chose qu'avant, la même demande n'a plus la même réponse. */
  choose(choice, saved = false) {
    if (saved || !choice.ready) {
      forgetBrowserReady();
    }
    this._volumes += saved ? 1 : 0;
    this.choice = choice;
    this._dropOther();
    this.onChange?.();
    void this._pump();
  }
  retry() {
    if (this.error !== null) {
      this.error = null;
      this._doneKey = "";
      if (this.circuits === null) {
        this._circuitsKey = null;
      }
    }
    this.onChange?.();
    void this._pump();
  }
  /** Les volumes ont changé : la même demande n'a plus la même réponse. */
  volumesChanged() {
    this._volumes += 1;
    void this._pump();
  }
  /** Les sondes de l'eau et du dehors ont changé : de même. */
  probesChanged() {
    this.volumesChanged();
  }
  /** Demande des choix courants, `null` s'il en manque. */
  request() {
    return buildRequest(this.choice, this.circuits ?? [], this._overview);
  }
  /**
   * L'analyse gardée répond à une autre demande (période, jours, heures…) : la nouvelle arrive, et ses
   * chiffres ne sont pas à montrer d'ici là. Une relecture de la même demande n'est pas concernée.
   */
  get outdated() {
    return this.analysis !== null && JSON.stringify(this.request()) !== this._answered;
  }
  /** Jamais les chiffres d'un circuit sous le nom d'un autre. */
  _dropOther() {
    const now = this.request();
    if (now === null || subject(now) !== this._subject) {
      this.analysis = null;
    }
  }
  _key(request) {
    return JSON.stringify([request, this._refreshKey, this._volumes, (/* @__PURE__ */ new Date()).toDateString()]);
  }
  /** Lit ce qui manque, une demande après l'autre ; la dernière demandée gagne. */
  async _pump() {
    if (this._running) {
      return;
    }
    this._running = true;
    let read = false;
    try {
      while (this._hass && this.onChange) {
        if (this._circuitsKey !== this._refreshKey) {
          read = true;
          await this._readCircuits(this._hass, this._refreshKey);
          continue;
        }
        const request = this.circuits === null ? null : this.request();
        if (request === null) {
          if (this.circuits !== null) {
            this.analysis = null;
            this.error = null;
            this._doneKey = "";
          }
          break;
        }
        const key = this._key(request);
        if (key === this._doneKey) {
          break;
        }
        read = true;
        await this._readAnalysis(this._hass, request, key);
      }
    } finally {
      this._running = false;
      this.busy = false;
      if (read) {
        this.onChange?.();
      }
    }
  }
  _start() {
    this.busy = true;
    this.error = null;
    this.onChange?.();
  }
  async _readCircuits(hass, key) {
    this._start();
    try {
      const circuits = await fetchCircuits(hass);
      const first = this.circuits === null;
      this.circuits = circuits;
      const gone = this.choice.circuit !== null && !circuits.some((c2) => c2.id === this.choice.circuit);
      if (first || gone) {
        const pick2 = circuits.find(usable) ?? circuits[0];
        this.choice = { ...this.choice, circuit: pick2?.id ?? null };
      }
    } catch (err) {
      this.circuits = null;
      this.analysis = null;
      this.error = codeOf$1(err);
    }
    this._circuitsKey = key;
  }
  async _readAnalysis(hass, request, key) {
    this._dropOther();
    this._subject = subject(request);
    this._start();
    try {
      const analysis = await fetchHeatingAnalysis(hass, request);
      this.analysis = analysis;
      this._answered = JSON.stringify(request);
      const own = browserReady();
      if (analysis.ready_at && own) {
        forgetBrowserReady();
        if (this.choice.ready === own) {
          this.choice = { ...this.choice, ready: void 0 };
        }
      }
      if (!request.days) {
        this.calendar = windowDays(analysis.window);
      }
    } catch (err) {
      this.analysis = null;
      this.error = codeOf$1(err);
    }
    this._doneKey = key;
    this._dropOther();
  }
}
const codeOf = (err) => err instanceof ScheduleCommandError ? err.code : "unknown";
class JournalSession {
  constructor() {
    this.changes = null;
    this.circuits = [];
    this.draft = null;
    this.problem = null;
    this.error = null;
    this.writeError = null;
    this.writeErrorAt = null;
    this.saving = false;
    this.open = null;
    this.comparison = null;
    this.comparisonError = null;
    this._key = null;
    this._reads = 0;
    this._comparisons = 0;
    this._stale = false;
  }
  /** L'onglet donne ce qu'il a reçu du panneau ; ne relit que sur « Actualiser ». */
  update(hass, refreshKey) {
    this._hass = hass;
    if (this._key !== refreshKey) {
      this._key = refreshKey;
      void this.load();
    } else if (this._stale) {
      void this._compare();
    }
  }
  /** Les volumes ont changé (§3.10) : la comparaison ouverte dit s'ils sont encore les mêmes. */
  volumesChanged() {
    this._comparisons += 1;
    this.comparison = null;
    this.comparisonError = null;
    this._stale = true;
  }
  async load() {
    const hass = this._hass;
    if (!hass) {
      return;
    }
    const read = ++this._reads;
    this.error = null;
    this.onChange?.();
    try {
      const [changes, circuits] = await Promise.all([fetchJournal(hass), fetchCircuits(hass)]);
      if (read !== this._reads) {
        return;
      }
      this.changes = changes;
      this.circuits = circuits;
      const { draft } = this;
      if (draft && draft.id === null && draft.before === "" && draft.after === "") {
        this.draft = { ...draft, before: lastValue(changes, draft) };
      }
      if (this.open !== null && !changes.some((c2) => c2.id === this.open)) {
        this.open = null;
      }
      void this._compare();
    } catch (err) {
      if (read === this._reads) {
        this.error = codeOf(err);
      }
    }
    this.onChange?.();
  }
  edit(draft) {
    this.draft = draft;
    this.problem = null;
    this.writeError = null;
    this.onChange?.();
  }
  async save() {
    const { draft } = this;
    if (!draft || !this._hass || this.saving) {
      return;
    }
    this.problem = draftProblem(draft);
    if (this.problem === null) {
      const saved = await this._write((hass) => this._store(hass, draft));
      if (saved && this.draft === draft) {
        this.draft = null;
      }
    }
    this.onChange?.();
  }
  async remove(id) {
    if (await this._write((hass) => deleteChange(hass, id), `delete:${id}`)) {
      if (this.draft?.id === id) {
        this.draft = null;
      }
      this.onChange?.();
    }
  }
  /** Corrige un réglage sans passer par la saisie (jours écartés). */
  async put(draft) {
    const { id, exclude } = draft;
    const saved = await this._write((hass) => this._store(hass, draft), `days:${id}`);
    if (saved && this.draft?.id === id) {
      this.draft = { ...this.draft, exclude };
    }
    this.onChange?.();
  }
  /** Réglage tel qu'il est enregistré : la liste est juste même si sa relecture tarde ou échoue. */
  async _store(hass, draft) {
    const stored = await saveChange(hass, draftFields(draft), draft.id ?? void 0);
    if (draft.id !== null && this.changes) {
      this.changes = this.changes.map((c2) => c2.id === draft.id ? stored : c2);
    }
  }
  /** Une écriture à la fois ; vrai si elle est faite. La liste est alors relue. */
  async _write(send, at = null) {
    if (!this._hass || this.saving) {
      return false;
    }
    this.saving = true;
    this.writeError = null;
    this.writeErrorAt = at;
    this.onChange?.();
    try {
      await send(this._hass);
    } catch (err) {
      this.writeError = codeOf(err);
      return false;
    } finally {
      this.saving = false;
    }
    void this.load();
    return true;
  }
  /** Ouvre la comparaison d'un réglage, ou la ferme. */
  toggle(id) {
    this.open = this.open === id ? null : id;
    void this._compare();
  }
  retryComparison() {
    void this._compare();
  }
  async _compare() {
    const { open, _hass: hass } = this;
    const asked = ++this._comparisons;
    this._stale = false;
    this.comparison = null;
    this.comparisonError = null;
    this.onChange?.();
    if (open === null || !hass) {
      return;
    }
    try {
      const comparison = await compareChange(hass, open);
      if (asked === this._comparisons) {
        this.comparison = comparison;
      }
    } catch (err) {
      if (asked === this._comparisons) {
        this.comparisonError = codeOf(err);
      }
    }
    this.onChange?.();
  }
}
function relayRoomRows(relay, writable, pending) {
  const rooms = relay.rooms ?? [];
  const linkedCount = rooms.filter((r2) => r2.linked).length;
  const busy = pending !== null && pending.relay === relay.device_id;
  return rooms.map((room) => {
    const isPending = busy && pending.room_id === room.room_id;
    const lastLinked = room.linked && linkedCount <= 1;
    let action = null;
    if (writable && !busy && !lastLinked) {
      action = room.linked ? "unlink" : "link";
    }
    return { ...room, pending: isPending, action, last_linked: lastLinked };
  });
}
function findRelay(overview, relayId) {
  for (const home of overview?.homes ?? []) {
    const relay = home.relays.find((r2) => r2.device_id === relayId);
    if (relay) {
      return relay;
    }
  }
  return void 0;
}
function pendingConfirmed(overview, pending) {
  const room = findRelay(overview, pending.relay)?.rooms?.find((r2) => r2.room_id === pending.room_id);
  return room !== void 0 && room.linked === pending.linked;
}
function sensorRoomAction(sensor, writable, pending) {
  if (!writable || pending !== null || sensor.cloud_room === void 0) {
    return null;
  }
  return sensor.cloud_room === null ? "assign" : "remove";
}
function sensorRoomChoices(sensor) {
  const current = sensor.cloud_room?.room_id;
  return (sensor.cloud_rooms ?? []).filter(
    (room) => room.sensor_id === null && room.room_id !== current
  );
}
function findSensor(overview, sensorId) {
  for (const home of overview?.homes ?? []) {
    const sensor = (home.sensors ?? []).find((s2) => s2.device_id === sensorId);
    if (sensor) {
      return sensor;
    }
  }
  return void 0;
}
function sensorPendingConfirmed(overview, pending) {
  const room = findSensor(overview, pending.sensor)?.cloud_room;
  if (room === void 0) {
    return false;
  }
  return pending.room_id === null ? room === null : room?.room_id === pending.room_id;
}
function linear(d0, d1, r0, r1) {
  return (v2) => r0 + (v2 - d0) * (r1 - r0) / (d1 - d0 || 1);
}
function niceAxis(lo, hi) {
  const pad = Math.max(0, (4 - (hi - lo)) / 2);
  const [a2, b2] = [lo - pad, hi + pad];
  const step = [1, 2, 5, 10, 20, 50].find((s2) => (b2 - a2) / s2 <= 5) ?? 100;
  return { lo: Math.floor(a2 / step) * step, hi: Math.ceil(b2 / step) * step, step };
}
const LABEL_PX = 52;
function timeTicks(win, width) {
  const room = Math.max(1, Math.floor(width / LABEL_PX));
  const hours = (win.end - win.start) / 36e5;
  const step = [3, 6, 12, 24, 48, 120, 168].find((h2) => hours / h2 <= room) ?? 240;
  const out = [];
  const d2 = new Date(win.start);
  while (d2.getTime() <= win.end) {
    out.push({ t: d2.getTime(), midnight: d2.getHours() === 0 });
    if (step >= 24) {
      d2.setDate(d2.getDate() + step / 24);
    } else {
      d2.setHours(d2.getHours() + step);
    }
  }
  return out;
}
const p = (n3) => String(Math.round(n3 * 10) / 10);
function linePath(spans, x2, y3) {
  let d2 = "";
  let prev = null;
  for (const s2 of spans) {
    if (s2.value === null) {
      if (prev?.avg) {
        d2 += `H${p(x2(prev.end))}`;
      }
      prev = null;
      continue;
    }
    const joined = prev !== null && prev.end === s2.start;
    if (prev?.avg && (!joined || !s2.avg)) {
      d2 += `H${p(x2(prev.end))}`;
    }
    d2 += joined && s2.avg && prev?.avg ? "" : `${joined ? "L" : "M"}${p(x2(s2.start))} ${p(y3(s2.value))}`;
    d2 += s2.avg ? `L${p(x2((s2.start + s2.end) / 2))} ${p(y3(s2.value))}` : `H${p(x2(s2.end))}`;
    prev = s2;
  }
  return prev?.avg ? `${d2}H${p(x2(prev.end))}` : d2;
}
function bandState(value) {
  return value === null ? "unknown" : value === EXERCISE ? "exercise" : value > 0 ? "on" : "off";
}
function bandBlocks(spans, win) {
  const out = [];
  const push = (start, end, state) => {
    const prev = out[out.length - 1];
    if (end <= start) {
      return;
    }
    if (prev && prev.state === state) {
      prev.end = end;
    } else {
      out.push({ start, end, state });
    }
  };
  let at = win.start;
  for (const s2 of spans) {
    push(at, s2.start, "unknown");
    push(s2.start, s2.end, bandState(s2.value));
    at = s2.end;
  }
  push(at, win.until, "unknown");
  return out;
}
async function readBatch(ids, call) {
  const unique = [...new Set(ids)];
  if (unique.length === 0) {
    return { rows: {}, failed: /* @__PURE__ */ new Set() };
  }
  try {
    return { rows: await call(unique) ?? {}, failed: /* @__PURE__ */ new Set() };
  } catch {
    const out = { rows: {}, failed: /* @__PURE__ */ new Set() };
    if (unique.length === 1) {
      out.failed.add(unique[0]);
      return out;
    }
    await Promise.all(
      unique.map(async (id) => {
        try {
          Object.assign(out.rows, await call([id]));
        } catch {
          out.failed.add(id);
        }
      })
    );
    return out;
  }
}
function sourcesKey(sources) {
  return JSON.stringify(sources);
}
async function fetchRoomHistory(hass, sources, days, win) {
  const start_time = new Date(win.start).toISOString();
  const end_time = new Date(win.until).toISOString();
  const ids = (list) => list.filter((s2) => s2 !== null).map((s2) => s2.entity_id);
  const temperatures = sources.heads.map((h2) => h2.temperature);
  const all = [...temperatures, ...sources.sensors.map((s2) => s2.source)];
  const numeric = ids([...all.filter((s2) => !s2?.attribute), ...sources.heads.map((h2) => h2.valve)]);
  const attributes = ids([sources.setpoint, sources.exercise, ...all.filter((s2) => s2?.attribute)]);
  const binary = ids([
    ...sources.heads.map((h2) => h2.demand),
    ...sources.relays.map((r2) => r2.source)
  ]);
  const history2 = (light) => (entity_ids) => hass.callWS({
    type: "history/history_during_period",
    start_time,
    end_time,
    entity_ids,
    minimal_response: light,
    no_attributes: light
  });
  const recent = days <= RECENT_DAYS;
  const [stats, states, climates] = await Promise.all([
    readBatch(
      numeric,
      (statistic_ids) => hass.callWS({
        type: "recorder/statistics_during_period",
        start_time,
        end_time,
        statistic_ids,
        period: "hour",
        types: ["mean", "min", "max"]
      })
    ),
    readBatch(recent ? [...numeric, ...binary] : binary, history2(true)),
    readBatch(attributes, history2(false))
  ]);
  if (!recent) {
    const missing = numeric.filter((id) => !stats.rows[id]?.length);
    const extra = await readBatch(missing, history2(true));
    Object.assign(states.rows, extra.rows);
    extra.failed.forEach((id) => states.failed.add(id));
  }
  const build = (id, name, source, read) => {
    if (source === null) {
      return { id, name, status: "no_entity", spans: [] };
    }
    const key = source.entity_id;
    const from = source.attribute ? climates : states;
    const spans = withOlderStatistics(
      spansFromHistory(from.rows[key] ?? [], win, source.attribute ? attributeState(source.attribute) : read),
      source.attribute ? [] : spansFromStatistics(stats.rows[key] ?? [], win)
    );
    const failed = from.failed.has(key) || !source.attribute && stats.failed.has(key);
    const status = spans.some((s2) => s2.value !== null) ? "ok" : failed ? "error" : "empty";
    return { id, name, status, spans };
  };
  const perHead = (key, read) => sources.heads.map((h2) => build(h2.id, h2.name, h2[key], read));
  const exercise = sources.exercise ? spansFromHistory(
    climates.rows[sources.exercise.entity_id] ?? [],
    win,
    flagState(sources.exercise.attribute)
  ) : [];
  return {
    window: win,
    temperatures: perHead("temperature", numericState),
    sensors: sources.sensors.map((s2) => build(s2.id, s2.name, s2.source, numericState)),
    setpoint: build("setpoint", "", sources.setpoint, numericState),
    valves: perHead("valve", numericState),
    demands: perHead("demand", binaryState).map((s2) => ({
      ...s2,
      spans: withExercise(s2.spans, exercise)
    })),
    relays: sources.relays.map((r2) => build(r2.id, r2.name, r2.source, binaryState))
  };
}
function ownEntities(hass, ident) {
  const device = haDeviceId(hass, ident);
  return device === null ? [] : Object.values(hass.entities ?? {}).filter(
    (e2) => e2.device_id === device && e2.platform === ALLY_PLATFORM && !e2.hidden
  );
}
function byKey(entries, domain, key) {
  const hit = entries.find(
    (e2) => e2.translation_key === key && e2.entity_id.startsWith(`${domain}.`)
  );
  return hit ? { entity_id: hit.entity_id } : null;
}
function temperatureOf(hass, entries) {
  const hit = entries.find(
    (e2) => e2.entity_id.startsWith("sensor.") && !e2.entity_category && hass.states?.[e2.entity_id]?.attributes.device_class === "temperature"
  );
  return hit ? { entity_id: hit.entity_id } : null;
}
function norm(name) {
  return (name ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}
function sameRoomName(room, name) {
  const key = norm(name);
  return key !== "" && (key === norm(room.name) || key === norm(room.name.replace(/ Group$/, "")));
}
function relaySources(hass, home, room) {
  const out = [];
  for (const relay of home.relays) {
    const rooms = relay.rooms ?? [];
    const matches = room.room_id ? rooms.filter((r2) => r2.room_id === room.room_id) : rooms.filter((r2) => sameRoomName(room, r2.name));
    const unique = matches.length === 1 && (Boolean(room.room_id) || home.rooms.filter((r2) => sameRoomName(r2, matches[0].name)).length === 1);
    if (unique && matches[0].linked) {
      const source = byKey(ownEntities(hass, relay.device_id), "binary_sensor", "boiler_relay");
      out.push({ id: relay.device_id, name: relay.name, source });
    }
  }
  const entries = Object.values(hass.entities ?? {}).filter((e2) => e2.platform === ALLY_PLATFORM);
  for (const target of entries) {
    if (target.translation_key !== "coordinator_relay_target" || !target.device_id) {
      continue;
    }
    const rooms = hass.states?.[target.entity_id]?.attributes.rooms;
    const linked2 = Array.isArray(rooms) && rooms.some((r2) => String(r2?.room_id ?? "") === room.id);
    if (linked2) {
      const device = hass.devices?.[target.device_id];
      out.push({
        id: target.device_id,
        name: device?.name_by_user || device?.name || "",
        source: byKey(
          entries.filter((e2) => e2.device_id === target.device_id && !e2.hidden),
          "binary_sensor",
          "coordinator_relay_reported"
        )
      });
    }
  }
  return out;
}
function roomSources(hass, home, room, rooms) {
  const single = room.kind === "single_head";
  const heads = roomHeads(room, rooms);
  let climate = rooms.find((r2) => r2.id === room.id)?.climate_entity_id ?? null;
  if (single) {
    climate = ownEntities(hass, heads[0].id).find((e2) => e2.entity_id.startsWith("climate."))?.entity_id ?? null;
  }
  return {
    heads: heads.map(({ id, name, head }) => {
      const own = ownEntities(hass, id);
      const reading = (key) => {
        const entity_id = head?.reading_entities?.[key];
        return entity_id ? { entity_id } : null;
      };
      return {
        id,
        name,
        temperature: reading("temperature") ?? temperatureOf(hass, own) ?? // Tête seule sur Zigbee2MQTT : la vue d'ensemble ne donne pas ses entités, mais son
        // thermostat porte la température qu'elle lit.
        (single && climate ? { entity_id: climate, attribute: "current_temperature" } : null),
        valve: byKey(own, "sensor", "valve_opening") ?? reading("valve_opening"),
        demand: reading("heat_required") ?? byKey(own, "binary_sensor", "heat_required")
      };
    }),
    sensors: roomSensors(home, room.id).map((s2) => ({
      id: s2.device_id,
      name: s2.name,
      source: temperatureOf(hass, ownEntities(hass, s2.device_id))
    })),
    setpoint: climate ? { entity_id: climate, attribute: "temperature" } : null,
    exercise: climate && !single ? { entity_id: climate, attribute: "valve_exercise" } : null,
    relays: relaySources(hass, home, room)
  };
}
var __defProp$1 = Object.defineProperty;
var __getOwnPropDesc$1 = Object.getOwnPropertyDescriptor;
var __decorateClass$1 = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc$1(target, key) : target;
  for (var i3 = decorators.length - 1, decorator; i3 >= 0; i3--)
    if (decorator = decorators[i3])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp$1(target, key, result);
  return result;
};
const COLORS = 8;
const LEFT = 34;
const RIGHT = 8;
const TIP_WIDTH = 210;
const COMPLETE = 0.98;
const newHistoryView = () => ({ days: 1, back: 0, more: null });
const WIDE = 560;
let DanfossAllyRoomHistory = class extends i$1 {
  constructor() {
    super(...arguments);
    this.overview = null;
    this.rooms = [];
    this.roomId = "";
    this.view = newHistoryView();
    this.refreshKey = 0;
    this.dark = false;
    this._history = null;
    this._busy = false;
    this._width = 600;
    this._unit = "°C";
    this._cursor = null;
    this._key = "";
    this._shownRoom = "";
    this._onPointer = (ev) => {
      const h2 = this._history;
      if (!h2) {
        return;
      }
      const box = ev.currentTarget.getBoundingClientRect();
      const at = linear(LEFT, this._width - RIGHT, h2.window.start, h2.window.end)(ev.clientX - box.left);
      this._cursor = Math.min(Math.max(at, h2.window.start), h2.window.until - 1);
    };
    this._onOutside = (ev) => {
      const onChart = ev.composedPath().some((n3) => n3 instanceof Element && n3.matches(".charts svg[role=img]"));
      if (!onChart) {
        this._cursor = null;
      }
    };
    this._onLeave = (ev) => {
      if (ev.pointerType !== "touch") {
        this._cursor = null;
      }
    };
    this._onKey = (ev) => {
      const h2 = this._history;
      const dir = ev.key === "ArrowLeft" ? -1 : ev.key === "ArrowRight" ? 1 : 0;
      if (!h2 || dir === 0) {
        return;
      }
      ev.preventDefault();
      const step = (h2.window.end - h2.window.start) / 96 * dir;
      const at = (this._cursor ?? h2.window.until) + step;
      this._cursor = Math.min(Math.max(at, h2.window.start), h2.window.until - 1);
    };
  }
  /** `hass` change à chaque état de la maison : seuls ses registres et son thème comptent ici. */
  shouldUpdate(changed) {
    if (changed.size > 1 || !changed.has("hass")) {
      return true;
    }
    const old = changed.get("hass");
    return !old || old.entities !== this.hass?.entities || old.devices !== this.hass?.devices || old.language !== this.hass?.language || old.themes?.darkMode !== this.hass?.themes?.darkMode;
  }
  willUpdate() {
    this.dark = this.hass?.themes?.darkMode ?? globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
    void this._load();
  }
  firstUpdated() {
    this._observe();
  }
  connectedCallback() {
    super.connectedCallback();
    globalThis.document?.addEventListener("pointerdown", this._onOutside);
    if (this.hasUpdated) {
      this._observe();
    }
  }
  _observe() {
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    this._observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry?.contentRect.width ?? 0);
      if (width > 0) {
        this._width = width;
      }
    });
    this._observer.observe(this.renderRoot.querySelector(".measure"));
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this._observer?.disconnect();
    globalThis.document?.removeEventListener("pointerdown", this._onOutside);
  }
  /** Change un choix de lecture, sur l'objet partagé avec le panneau. */
  _choose(change) {
    Object.assign(this.view, change);
    this.requestUpdate();
  }
  /** Relit l'historique si la pièce, la période, ses entités ou `refreshKey` ont changé. */
  async _load() {
    const found = findRoom(this.overview, this.roomId);
    if (!this.hass || !found) {
      return;
    }
    const sources = roomSources(this.hass, found.home, found.room, this.rooms);
    const win = timeWindow(this.view.days, this.view.back, Date.now());
    const key = [found.room.id, this.view.days, win.start, this.refreshKey, sourcesKey(sources)].join("|");
    if (key === this._key) {
      return;
    }
    this._key = key;
    this._busy = true;
    this._cursor = null;
    const probe = sources.heads.find((h2) => h2.temperature && !h2.temperature.attribute)?.temperature;
    const unit = probe ? this.hass.states?.[probe.entity_id]?.attributes.unit_of_measurement : null;
    this._unit = typeof unit === "string" ? unit : "°C";
    if (this._shownRoom !== found.room.id) {
      this._history = null;
      this._shownRoom = found.room.id;
    }
    const history2 = await fetchRoomHistory(this.hass, sources, this.view.days, win);
    if (key === this._key) {
      this._history = history2;
      this._busy = false;
    }
  }
  // --- Mise en forme -------------------------------------------------------------------------
  _number(value, digits = 1) {
    return value.toLocaleString(language(this.hass), { maximumFractionDigits: digits });
  }
  _share(value) {
    return shareText(value);
  }
  _date(ms, options) {
    return new Intl.DateTimeFormat(language(this.hass), options).format(ms);
  }
  // --- Rendu ---------------------------------------------------------------------------------
  render() {
    const history2 = this._history;
    return b`
      <section>
        <div class="history-head">
          <h2>${t$1(this.hass, "hist_title")}</h2>
          ${this._renderFilters()}
        </div>
        <div class="measure"></div>
        ${history2 ? b`<div class=${this._busy ? "busy" : ""} aria-busy=${this._busy}>
              ${this._renderHistory(history2)}
            </div>` : b`<p class="note loading" role="status">${t$1(this.hass, "hist_loading")}</p>`}
      </section>
    `;
  }
  _renderFilters() {
    const { days: shown, back } = this.view;
    const win = timeWindow(shown, back, Date.now());
    const day = { weekday: "short", day: "numeric", month: "short" };
    const from = this._date(win.start, day);
    const to = this._date(win.end - 1, day);
    return b`
      <div class="filters">
        <span class="group" role="group" aria-label=${t$1(this.hass, "hist_period")}>
          ${PERIODS.map(
      (days) => b`<button
              aria-pressed=${days === shown ? "true" : "false"}
              @click=${() => this._choose({ days, back: 0 })}
            >
              ${days === 1 ? t$1(this.hass, "hist_day") : t$1(this.hass, "hist_days_n", { n: days })}
            </button>`
    )}
        </span>
        <span class="group">
          <button aria-label=${t$1(this.hass, "hist_previous")} @click=${() => this._choose({ back: back + 1 })}>‹</button>
          <span class="dates">${from === to ? from : `${from} – ${to}`}</span>
          <button
            aria-label=${t$1(this.hass, "hist_next")}
            ?disabled=${back === 0}
            @click=${() => this._choose({ back: back - 1 })}
          >
            ›
          </button>
        </span>
      </div>
    `;
  }
  _renderHistory(h2) {
    const unit = this._unit;
    const heads = (list) => list.map((series, i3) => ({
      series,
      color: `var(--s${i3 % COLORS})`,
      dash: i3 < COLORS ? "" : "2 4",
      cls: ""
    }));
    const setpoint = {
      series: { ...h2.setpoint, name: t$1(this.hass, "hist_setpoint") },
      color: "var(--ink2)",
      dash: "6 4",
      cls: "setpoint"
    };
    const temperatures = [
      setpoint,
      ...heads(h2.temperatures),
      ...h2.sensors.map((series, i3) => ({
        series: { ...series, name: series.name || t$1(this.hass, "hist_sensor") },
        color: "var(--ink)",
        dash: i3 === 0 ? "" : "2 4",
        cls: "sensor"
      }))
    ];
    const valves = heads(h2.valves);
    const demands = heads(h2.demands);
    const relays = h2.relays.map((series) => ({
      series: { ...series, name: series.name || t$1(this.hass, "hist_relay") },
      color: "var(--ink2)",
      dash: "",
      cls: ""
    }));
    const values = temperatures.flatMap(({ series }) => {
      const s2 = spanStats(series.spans);
      return s2 ? [s2.min, s2.max] : [];
    });
    const degrees = (v2) => `${this._number(v2)} ${unit}`;
    const percent = (v2) => `${Math.round(v2)} %`;
    const onOff = (v2) => t$1(this.hass, v2 === EXERCISE ? "valve_exercise" : v2 > 0 ? "hist_on" : "hist_off");
    const temperatureTitle = t$1(this.hass, "hist_temperature", { unit });
    const more = this.view.more ?? this._width >= WIDE;
    return b`
      <div
        class="charts"
        @pointerleave=${this._onLeave}
        @pointercancel=${() => this._cursor = null}
      >
        <h3>${temperatureTitle}</h3>
        ${this._renderLegend(temperatures)}
        ${values.length > 0 ? this._renderLines(h2, temperatures, niceAxis(Math.min(...values), Math.max(...values)), 180, temperatureTitle) : A}
        ${this._renderAbsent(temperatures)}
        ${h2.sensors.length === 0 ? b`<p class="absent">${t$1(this.hass, "hist_no_sensor")}</p>` : A}

        <details class="more" ?open=${more}>
        <summary @click=${(ev) => this._toggleMore(ev)}>${t$1(this.hass, "hist_more")}</summary>
        <h3>${t$1(this.hass, "hist_valve")}</h3>
        ${this._renderLegend(valves)}
        ${valves.some((m2) => m2.series.status === "ok") ? this._renderLines(h2, valves, { lo: 0, hi: 100, step: 25 }, 130, t$1(this.hass, "hist_valve")) : A}
        ${this._renderAbsent(valves)}

        ${this._renderBands(h2, "hist_demand", demands)}
        ${relays.length > 0 ? this._renderBands(h2, "hist_relay", relays) : b`<h3>${t$1(this.hass, "hist_relay")}</h3>
              <p class="absent">${t$1(this.hass, "hist_no_relay")}</p>`}
        </details>
        ${this._renderTip(h2, [
      { title: "", marks: temperatures, format: degrees },
      { title: t$1(this.hass, "hist_valve"), marks: valves, format: percent },
      { title: t$1(this.hass, "hist_demand"), marks: demands, format: onOff },
      { title: t$1(this.hass, "hist_relay"), marks: relays, format: onOff }
    ])}
      </div>
      ${this._renderReading(h2, unit)}
      ${this.view.days > RECENT_DAYS ? b`<p class="note">
            ${t$1(this.hass, "hist_hourly")} ${t$1(this.hass, "hist_recent_only")}
          </p>` : A}
      <p class="note">${t$1(this.hass, "hist_head_note")}</p>
      ${this._renderTable(h2, [
      { title: temperatureTitle, marks: temperatures, digits: 1, binary: false },
      { title: t$1(this.hass, "hist_valve"), marks: valves, digits: 0, binary: false },
      { title: t$1(this.hass, "hist_demand"), marks: demands, digits: 0, binary: true },
      { title: t$1(this.hass, "hist_relay"), marks: relays, digits: 0, binary: true }
    ])}
    `;
  }
  /** Le clic arrive avant que le navigateur n'ouvre ou ne ferme. */
  _toggleMore(ev) {
    this.view.more = !ev.currentTarget.closest("details").open;
  }
  /** Lecture de la période : seulement ce que les mesures montrent, et ce qui leur manque. */
  _renderReading(h2, unit) {
    const margin = unit === "°F" ? 1 : 0.5;
    const r2 = roomReading(h2, margin);
    const deg = (v2) => `${this._number(v2)} ${unit}`;
    const facts = [];
    if (r2.temperature) {
      facts.push(
        t$1(this.hass, r2.temperature.from === "sensor" ? "hist_read_sensor" : "hist_read_heads", {
          mean: deg(r2.temperature.mean),
          min: deg(r2.temperature.min),
          max: deg(r2.temperature.max)
        })
      );
    }
    if (r2.below !== null) {
      facts.push(t$1(this.hass, "hist_read_below", { margin: deg(margin), share: this._share(r2.below) }));
    }
    if (r2.valve) {
      facts.push(t$1(this.hass, "hist_read_valve", { mean: `${Math.round(r2.valve.mean)} %` }));
      if (r2.valve.full !== null) {
        facts.push(
          t$1(this.hass, "hist_read_full", {
            full: `${FULL_VALVE$1} %`,
            share: this._share(r2.valve.full)
          })
        );
      }
    }
    if (r2.relay !== null) {
      facts.push(t$1(this.hass, "hist_read_relay", { share: this._share(r2.relay) }));
    }
    const groups = [
      [t$1(this.hass, "reading_temperature"), h2.temperatures],
      [t$1(this.hass, "hist_sensor"), h2.sensors],
      [t$1(this.hass, "hist_setpoint"), [h2.setpoint]],
      [t$1(this.hass, "reading_valve_opening"), h2.valves],
      [t$1(this.hass, "hist_demand"), h2.demands],
      [t$1(this.hass, "hist_relay"), h2.relays]
    ];
    const missing = groups.filter(([, list]) => !list.some((s2) => s2.status === "ok"));
    const partial = groups.flatMap(([name, list]) => {
      const known = list.filter((s2) => s2.status === "ok");
      if (known.length === 0) {
        return [];
      }
      const worst = Math.min(...list.map((s2) => coverage(s2.spans, h2.window)));
      return worst < COMPLETE ? [t$1(this.hass, "hist_gap_item", { name: name.toLowerCase(), share: this._share(worst) })] : [];
    });
    return b`
      <div class="reading">
        <b>${t$1(this.hass, "hist_reading")}</b>
        ${facts.length > 0 ? facts.join(" ") : t$1(this.hass, "hist_read_nothing")}
        ${missing.length > 0 ? b`<p>
              ${t$1(this.hass, "hist_missing", { list: missing.map(([n3]) => n3.toLowerCase()).join(", ") })}
            </p>` : A}
        ${partial.length > 0 ? b`<p>${t$1(this.hass, "hist_gaps", { list: partial.join(", ") })}</p>` : A}
        ${facts.length > 0 ? b`<p class="note">
              ${t$1(this.hass, "hist_read_caveat")}
              ${this.view.days > RECENT_DAYS ? t$1(this.hass, "hist_read_hourly") : A}
            </p>` : A}
      </div>
    `;
  }
  _renderKey(m2) {
    return b`<svg class="key" viewBox="0 0 18 4" aria-hidden="true">
      <line x1="0" x2="18" y1="2" y2="2" style="stroke:${m2.color};stroke-width:3" stroke-dasharray=${m2.dash || A}></line>
    </svg>`;
  }
  _renderLegend(marks) {
    return b`<div class="legend">
      ${marks.filter((m2) => m2.series.status === "ok").map((m2) => b`<span>${this._renderKey(m2)}${m2.series.name}</span>`)}
    </div>`;
  }
  /** Une ligne par mesure absente, avec sa raison. */
  _renderAbsent(marks) {
    return marks.flatMap(
      ({ series: { status, name } }) => status === "ok" ? [] : [b`<p class="absent">${t$1(this.hass, `hist_status_${status}`, { name })}</p>`]
    );
  }
  _x(h2) {
    return linear(h2.window.start, h2.window.end, LEFT, this._width - RIGHT);
  }
  _renderTimeAxis(h2, x2, bottom, height) {
    return timeTicks(h2.window, this._width - LEFT - RIGHT).map(({ t: at, midnight }) => {
      const px = x2(at);
      const label = this.view.days === 1 ? this._date(at, { hour: "2-digit", minute: "2-digit" }) : midnight ? this._date(at, { day: "numeric", month: "short" }) : this._date(at, { hour: "2-digit", minute: "2-digit" });
      const edge = px > this._width - 24;
      return w`<line class="grid" x1=${px} x2=${px} y1="4" y2=${bottom}></line>
        <text x=${edge ? this._width : px} y=${height - 4} text-anchor=${edge ? "end" : "middle"}>${label}</text>`;
    });
  }
  _renderCursor(x2, bottom) {
    return this._cursor === null ? A : w`<line class="cursor" x1=${x2(this._cursor)} x2=${x2(this._cursor)} y1="4" y2=${bottom}></line>`;
  }
  _renderLines(h2, marks, axis, height, title) {
    const bottom = height - 20;
    const x2 = this._x(h2);
    const y3 = linear(axis.lo, axis.hi, bottom, 8);
    const rows = [];
    for (let v2 = axis.lo; v2 <= axis.hi; v2 += axis.step) {
      rows.push(v2);
    }
    return b`<svg
      height=${height}
      viewBox="0 0 ${this._width} ${height}"
      role="img"
      tabindex="0"
      aria-label=${t$1(this.hass, "hist_chart_aria", { title })}
      @pointermove=${this._onPointer}
      @pointerdown=${this._onPointer}
      @keydown=${this._onKey}
      @blur=${() => this._cursor = null}
    >
      ${rows.map(
      (v2) => w`<line class="grid" x1=${LEFT} x2=${this._width - RIGHT} y1=${y3(v2)} y2=${y3(v2)}></line>
          <text x=${LEFT - 6} y=${y3(v2) + 4} text-anchor="end">${v2}</text>`
    )}
      ${this._renderTimeAxis(h2, x2, bottom, height)}
      ${marks.map(
      (m2) => w`<path class="line ${m2.cls}" d=${linePath(m2.series.spans, x2, y3)}
          style=${m2.cls ? "" : `stroke:${m2.color}`} stroke-dasharray=${m2.dash || A}></path>`
    )}
      ${this._renderCursor(x2, bottom)}
    </svg>`;
  }
  /** Une bande par série : marche en couleur, arrêt en gris, pas de mesure en hachures. */
  _renderBands(h2, titleKey, marks) {
    const known = marks.filter((m2) => m2.series.status === "ok");
    const x2 = this._x(h2);
    const pitch = 30;
    const bottom = known.length * pitch;
    const height = bottom + 20;
    const title = t$1(this.hass, titleKey);
    const id = `hatch-${titleKey}`;
    const exercised = known.some((m2) => m2.series.spans.some((s2) => s2.value === EXERCISE));
    const pattern = w`<defs><pattern id=${id} width="6" height="6" patternUnits="userSpaceOnUse"
      patternTransform="rotate(45)"><line class="hatch" x1="0" x2="0" y1="0" y2="6"></line></pattern></defs>`;
    return b`
      <h3>${title}</h3>
      ${known.length === 0 ? A : b`<div class="legend">
              <span
                >${known.map(
      (m2) => b`<svg class="swatch" aria-hidden="true">
                    <rect width="14" height="10" style="fill:${m2.color}"></rect>
                  </svg>`
    )}${t$1(this.hass, "hist_on")}</span
              >
              <span
                ><svg class="swatch" aria-hidden="true"><rect class="off" width="14" height="10"></rect></svg
                >${t$1(this.hass, "hist_off")}</span
              >
              ${exercised ? b`<span
                    ><svg class="swatch" aria-hidden="true"><rect class="exercise" width="14" height="10"></rect></svg
                    >${t$1(this.hass, "valve_exercise")}</span
                  >` : A}
              <span
                ><svg class="swatch" aria-hidden="true">
                  <rect class="hatch-box" width="14" height="10" fill="url(#${id})"></rect></svg
                >${t$1(this.hass, "hist_unknown")}</span
              >
            </div>
            <svg
              height=${height}
              viewBox="0 0 ${this._width} ${height}"
              role="img"
              tabindex="0"
              aria-label=${t$1(this.hass, "hist_chart_aria", { title })}
              @pointermove=${this._onPointer}
              @pointerdown=${this._onPointer}
              @keydown=${this._onKey}
              @blur=${() => this._cursor = null}
            >
              ${pattern} ${this._renderTimeAxis(h2, x2, bottom, height)}
              ${known.map(
      (m2, i3) => w`<text x=${LEFT} y=${i3 * pitch + 12}>${m2.series.name}</text>
                  ${bandBlocks(m2.series.spans, h2.window).map(
        (b2) => w`<rect x=${x2(b2.start)} y=${i3 * pitch + 16}
                      width=${Math.max(0.5, x2(b2.end) - x2(b2.start))} height="10"
                      class=${b2.state === "off" || b2.state === "exercise" ? b2.state : b2.state === "unknown" ? "hatch-box" : ""}
                      style=${b2.state === "on" ? `fill:${m2.color}` : ""}
                      fill=${b2.state === "unknown" ? `url(#${id})` : A}></rect>`
      )}`
    )}
              ${this._renderCursor(x2, bottom)}
            </svg>`}
      ${this._renderAbsent(marks)}
    `;
  }
  _renderTip(h2, groups) {
    const at = this._cursor;
    if (at === null) {
      return A;
    }
    const px = this._x(h2)(at);
    const narrow = this._width < 2 * TIP_WIDTH + 60;
    const left = px + 12 + TIP_WIDTH > this._width ? Math.max(0, px - 12 - TIP_WIDTH) : px + 12;
    const when = this._date(at, {
      weekday: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
    const line = (m2, format) => {
      const v2 = valueAt(m2.series.spans, at);
      return b`<div>
        ${this._renderKey(m2)}<span class="name">${m2.series.name}</span><b>${v2 === null ? "–" : format(v2)}</b>
      </div>`;
    };
    return b`<div class="tip ${narrow ? "dock" : ""}" role="status" style=${narrow ? "" : `left:${left}px`}>
      <strong>${when}</strong>
      ${groups.map((g2) => {
      const known = g2.marks.filter((m2) => m2.series.status === "ok");
      return known.length === 0 ? A : b`${g2.title ? b`<div class="note">${g2.title}</div>` : A}
            ${known.map((m2) => line(m2, g2.format))}`;
    })}
    </div>`;
  }
  /** Les mêmes données en chiffres, pour qui ne lit pas les courbes. */
  _renderTable(h2, groups) {
    const cells = (spans, digits, binary) => {
      const s2 = spanStats(spans);
      if (!s2) {
        return ["–", "–", "–", "–"];
      }
      if (binary) {
        const exercise = shareOfTime(spans, (v2) => v2 === EXERCISE) ?? 0;
        const on = this._share(shareOfTime(spans, (v2) => v2 > 0) ?? 0);
        return [
          "–",
          "–",
          "–",
          exercise > 0 ? `${on} (${t$1(this.hass, "valve_exercise")} ${this._share(exercise)})` : on
        ];
      }
      return [this._number(s2.mean, digits), this._number(s2.min, digits), this._number(s2.max, digits), "–"];
    };
    return b`<details>
      <summary>${t$1(this.hass, "hist_table")}</summary>
      <div class="table">
        <table>
          <thead>
            <tr>
              ${["series", "mean", "min", "max", "on", "coverage"].map(
      (c2) => b`<th scope="col">${t$1(this.hass, `hist_col_${c2}`)}</th>`
    )}
            </tr>
          </thead>
          <tbody>
            ${groups.flatMap(
      (g2) => g2.marks.map(
        (m2) => b`<tr>
                  <th scope="row">${g2.title} · ${m2.series.name}</th>
                  ${cells(m2.series.spans, g2.digits, g2.binary).map((c2) => b`<td>${c2}</td>`)}
                  <td>${this._share(coverage(m2.series.spans, h2.window))}</td>
                </tr>`
      )
    )}
          </tbody>
        </table>
      </div>
    </details>`;
  }
};
DanfossAllyRoomHistory.styles = roomHistoryStyles;
__decorateClass$1([
  n2({ attribute: false })
], DanfossAllyRoomHistory.prototype, "hass", 2);
__decorateClass$1([
  n2({ attribute: false })
], DanfossAllyRoomHistory.prototype, "overview", 2);
__decorateClass$1([
  n2({ attribute: false })
], DanfossAllyRoomHistory.prototype, "rooms", 2);
__decorateClass$1([
  n2({ attribute: false })
], DanfossAllyRoomHistory.prototype, "roomId", 2);
__decorateClass$1([
  n2({ attribute: false })
], DanfossAllyRoomHistory.prototype, "view", 2);
__decorateClass$1([
  n2({ attribute: false })
], DanfossAllyRoomHistory.prototype, "refreshKey", 2);
__decorateClass$1([
  n2({ type: Boolean, reflect: true })
], DanfossAllyRoomHistory.prototype, "dark", 2);
__decorateClass$1([
  r$1()
], DanfossAllyRoomHistory.prototype, "_history", 2);
__decorateClass$1([
  r$1()
], DanfossAllyRoomHistory.prototype, "_busy", 2);
__decorateClass$1([
  r$1()
], DanfossAllyRoomHistory.prototype, "_width", 2);
__decorateClass$1([
  r$1()
], DanfossAllyRoomHistory.prototype, "_cursor", 2);
DanfossAllyRoomHistory = __decorateClass$1([
  customElement("danfoss-ally-room-history")
], DanfossAllyRoomHistory);
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __decorateClass = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc(target, key) : target;
  for (var i3 = decorators.length - 1, decorator; i3 >= 0; i3--)
    if (decorator = decorators[i3])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp(target, key, result);
  return result;
};
const RELAY_WATCH_MS = 3e3;
const RELAY_WATCH_TRIES = 40;
const hasRooms = (overview) => (overview?.homes ?? []).some((h2) => h2.rooms.length > 0);
const hasGroups = (overview) => (overview?.homes ?? []).some((h2) => h2.rooms.some((r2) => !isSingleHead(r2)));
const EMPTY_LASTS_MS = 18e4;
const EMPTY_GAP_MS = 9e4;
let DanfossAllyPanel = class extends i$1 {
  constructor() {
    super(...arguments);
    this.narrow = false;
    this._overview = null;
    this._rooms = [];
    this._loaded = false;
    this._refreshing = false;
    this._showOtherAreas = readShowOtherAreas();
    this._path = FLEET_PATH;
    this._ready = false;
    this._overviewAt = null;
    this._roomsAt = null;
    this._overviewFailed = false;
    this._roomsFailed = false;
    this._refreshes = 0;
    this._shownTab = null;
    this._historyView = newHistoryView();
    this._heating = new HeatingSession();
    this._journal = new JournalSession();
    this._nav = {
      href: (path) => this._href(path),
      navigate: (path, ev) => this._navigate(path, ev)
    };
    this._relayPending = null;
    this._relayNote = null;
    this._sensorPending = null;
    this._sensorNote = null;
    this._sensorChoice = "";
    this._sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    this._live = new LiveReader(
      () => this._fetch(),
      (reading) => this._show(reading)
    );
    this._watched = null;
    this._frozen = null;
    this._empty = null;
    this._refreshed = 0;
    this._focusedHref = null;
    this._restorePath = null;
  }
  connectedCallback() {
    super.connectedCallback();
    if (this._loaded) {
      this._live.start();
    }
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this._live.stop();
  }
  willUpdate(changed) {
    if (changed.has("route")) {
      this._followRoute(this.route?.path ?? FLEET_PATH);
    }
    this._focusedHref = changed.has("_overview") && !changed.has("_path") ? this.shadowRoot?.activeElement?.getAttribute("href") ?? null : null;
    if (changed.has("_path")) {
      this._frozen = null;
      this._sensorChoice = "";
      this._sensorNote = null;
    }
  }
  updated(changed) {
    const tab = tabOf(parsePath(this._path));
    if (tab !== this._shownTab) {
      this._shownTab = tab;
      this.renderRoot.querySelector('.tab[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    if (this._restorePath !== null) {
      const path = this._restorePath;
      this._restorePath = null;
      withoutAsking(() => this._pushPath(path));
    }
    this._keepFocus();
    if (changed.has("hass") && this.hass) {
      if (!this._loaded) {
        if (this.isConnected !== false) {
          this._loaded = true;
          this._live.start();
        }
      } else if (this._statesChanged(changed.get("hass"), this.hass)) {
        this._live.changed();
      }
    }
  }
  /**
   * La route vient de Home Assistant. Le plus souvent `leave-guard.ts` a déjà demandé ; ici, le
   * bouton retour que le navigateur n'a pas laissé annuler (pas d'API Navigation, ou deux retours
   * de suite sans toucher la page) : l'adresse a changé, elle est remise.
   */
  _followRoute(path) {
    const same2 = path === this._path || path === "/" && this._path === FLEET_PATH;
    if (!same2 && !confirmLeave()) {
      this._restorePath = this._path;
      return;
    }
    this._path = path;
  }
  /** Une ligne ajoutée ou retirée ne doit pas laisser le focus sur le lien d'à côté. */
  _keepFocus() {
    const href = this._focusedHref;
    if (href === null || this.shadowRoot?.activeElement?.getAttribute("href") === href) {
      return;
    }
    const links = this.shadowRoot?.querySelectorAll("a[href]") ?? [];
    [...links].find((a2) => a2.getAttribute("href") === href)?.focus({ preventScroll: true });
  }
  /**
   * Un état de l'intégration a-t-il changé ? Ses entités, et celles que Zigbee2MQTT crée pour ses
   * têtes (`reading_entities`). Home Assistant remplace l'objet d'un état à chaque changement.
   */
  _statesChanged(before, now) {
    if (!before || before.entities !== now.entities) {
      return true;
    }
    if (before.states === now.states) {
      return false;
    }
    if (this._watched?.entities !== now.entities || this._watched?.rooms !== this._rooms) {
      const own = Object.values(now.entities ?? {}).filter((e2) => e2.platform === ALLY_PLATFORM).map((e2) => e2.entity_id);
      const readings = this._rooms.flatMap(
        (r2) => r2.heads.flatMap((h2) => Object.values(h2.reading_entities ?? {}))
      );
      this._watched = { entities: now.entities, rooms: this._rooms, ids: [...own, ...readings] };
    }
    return this._watched.ids.some((id) => before.states?.[id] !== now.states?.[id]);
  }
  /** Mémoire de Home Assistant seulement : ni `schedule/get` ni `refresh`, qui liraient le cloud. */
  async _fetch() {
    const hass = this.hass;
    const at = Date.now();
    const ticket = readTicket();
    const [overview, rooms] = await Promise.all([fetchOverview(hass), readRooms(hass)]);
    return { overview, rooms, ticket, at };
  }
  /**
   * Montre une lecture. Ce qui a échoué, ou s'est vidé d'un coup, laisse l'état d'avant et son heure ;
   * ce qui reste vide (`EMPTY_LASTS_MS`) est l'état réel.
   */
  _show(reading) {
    this._ready = true;
    const overview = reading?.overview ?? null;
    const emptied = overview !== null && hasRooms(this._overview) && !hasRooms(overview);
    const at = reading?.at ?? 0;
    const follows = this._empty !== null && at - this._empty.last <= EMPTY_GAP_MS;
    this._empty = emptied ? { since: follows ? this._empty.since : at, last: at } : null;
    const lasting = this._empty !== null && at - this._empty.since >= EMPTY_LASTS_MS;
    this._overviewFailed = overview === null || emptied && !lasting;
    if (reading && !this._overviewFailed) {
      this._overview = overview;
      this._overviewAt = reading.at;
    }
    const rooms = reading?.rooms ?? null;
    const expected = hasGroups(this._overview) || this._overviewFailed && this._rooms.length > 0;
    this._roomsFailed = rooms === null || rooms.length === 0 && expected;
    if (reading && rooms && !this._roomsFailed) {
      this._rooms = rooms;
      this._roomsAt = reading.at;
      this._roomCard?.showRooms(rooms, reading.ticket);
    }
    return !this._overviewFailed && !this._roomsFailed;
  }
  async _refresh() {
    if (!this.hass || this._refreshing) {
      return;
    }
    this._refreshing = true;
    this._refreshes += 1;
    try {
      void this._roomCard?.refreshSchedule();
      await this._live.read();
    } finally {
      this._refreshed += 1;
      this._refreshing = false;
    }
  }
  /**
   * Données de l'historique d'une pièce et des onglets d'analyse : celles de l'ouverture de la page ou du dernier
   * « Actualiser ». Une relecture automatique ne les change pas : elle relancerait leurs lectures
   * lourdes (pièce ou relais modifié, passage de minuit) et bougerait une saisie en cours. Seule
   * exception : une ouverture sans pièces (démarrage, lecture en échec) se complète quand elles arrivent.
   */
  _analysisData() {
    const key = `${this._path}|${this._refreshed}`;
    const overview = this._overview;
    if (overview) {
      const listed = !hasGroups(overview) || this._rooms.length > 0;
      const filled = hasRooms(overview) ? listed ? 2 : 1 : 0;
      if (this._frozen?.key !== key || filled > this._frozen.filled) {
        this._frozen = { key, filled, overview, rooms: this._rooms };
      }
    }
    return this._frozen;
  }
  /** Heure de l'état affiché ; un échec le dit, sans rien effacer. */
  _renderReadAt(view) {
    const fleet = view.view === "fleet";
    const at = fleet ? this._overviewAt : Math.min(this._overviewAt ?? Infinity, this._roomsAt ?? Infinity);
    const when = at !== null && Number.isFinite(at) ? formatReadAt(new Date(at).toISOString(), language(this.hass)) : null;
    const failed = this._overviewFailed || !fleet && this._roomsFailed;
    return b`<div class="read-at ${failed && when ? "failed" : ""}">
      ${when ? b`<span>${t$1(this.hass, "panel_read_at", { when })}</span>` : A}
      <span role="status">${failed && when ? t$1(this.hass, "panel_read_failed") : A}</span>
    </div>`;
  }
  /** Adresse d'un niveau, pour l'attribut `href` (clic milieu, copie du lien). */
  _href(path) {
    return this.route ? `${this.route.prefix}${path}` : "#";
  }
  /**
   * Va à un niveau du panneau. Dans Home Assistant : entrée d'historique + événement
   * `location-changed`, que le routeur de HA traduit en nouvelle `route` (le bouton
   * retour du navigateur marche donc). Hors HA (démo, tests) : état interne seul.
   */
  _navigate(path, ev) {
    const mouse = ev;
    if (mouse && (mouse.ctrlKey || mouse.metaKey || mouse.shiftKey || mouse.button > 0)) {
      return;
    }
    ev?.preventDefault();
    if (path === this._path || !confirmLeave()) {
      return;
    }
    this._path = path;
    this._pushPath(path);
    if (this.route && typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }
  }
  _pushPath(path) {
    if (this.route && typeof history !== "undefined" && typeof window !== "undefined") {
      history.pushState(null, "", `${this.route.prefix}${path}`);
      window.dispatchEvent(
        new CustomEvent("location-changed", {
          detail: { replace: false },
          bubbles: true,
          composed: true
        })
      );
    }
  }
  _toggleOtherAreas() {
    this._showOtherAreas = !this._showOtherAreas;
    writeShowOtherAreas(this._showOtherAreas);
  }
  /** Ouvre ou ferme le menu latéral, par l'événement qu'écoute Home Assistant. */
  _toggleMenu() {
    this.dispatchEvent(
      new CustomEvent("hass-toggle-menu", { detail: {}, bubbles: true, composed: true })
    );
  }
  _title() {
    const tab = tabOf(parsePath(this._path));
    return tab === "building" ? t$1(this.hass, "panel_title") : `Danfoss Ally — ${t$1(this.hass, `tab_${tab}`)}`;
  }
  /** Barre du haut avec le bouton de menu, comme celle des autres panneaux de HA. */
  _renderToolbar() {
    return b`
      <div class="toolbar">
        <button class="menu" aria-label=${t$1(this.hass, "panel_menu")} @click=${this._toggleMenu}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path fill="currentColor" d="M3,6H21V8H3V6M3,11H21V13H3V11M3,16H21V18H3V16Z" />
          </svg>
        </button>
        <h1>${this._title()}</h1>
      </div>
    `;
  }
  render() {
    const overview = this._overview;
    const toolbar = showMenuButton(this.hass, this.narrow);
    const view = parsePath(this._path);
    if (view.view !== "room" || view.roomId !== this._roomCardId) {
      this._roomCard = void 0;
      this._roomCardId = void 0;
    }
    return b`
      ${toolbar ? this._renderToolbar() : A}
      <div class="page">
        <header class="bar">
          ${toolbar ? A : b`<h1>${this._title()}</h1>`}
          <span class="bar-actions">
            ${view.view === "fleet" ? b`<button
                  class="refresh toggle ${this._showOtherAreas ? "on" : ""}"
                  role="switch"
                  aria-checked=${this._showOtherAreas ? "true" : "false"}
                  @click=${this._toggleOtherAreas}
                >
                  ${t$1(this.hass, "panel_show_other_areas")}
                </button>` : A}
            <button class="refresh" @click=${this._refresh} ?disabled=${this._refreshing}>
              ${t$1(this.hass, "refresh")}
            </button>
          </span>
        </header>
        ${this._renderTabs(view)}
        ${tabOf(view) === "building" ? this._renderReadAt(view) : A}
        ${view.view === "balancing" || view.view === "curve" ? this._renderHeating(view.view) : view.view === "journal" ? this._renderJournal() : view.view === "room" ? this._renderRoomPage(overview, view.roomId) : view.view === "element" ? this._renderElementPage(overview, view.deviceId) : b`${overview ? this._renderBody(overview) : this._renderUnavailable()}
            ${this._showOtherAreas ? this._renderOtherAreas() : A}`}
        <footer class="foot">${t$1(this.hass, "version", { version: CARD_VERSION })}</footer>
      </div>
    `;
  }
  /** Onglets : des liens, pour garder une adresse et le bouton retour. */
  _renderTabs(view) {
    const current = tabOf(view);
    const paths = {
      building: FLEET_PATH,
      balancing: BALANCING_PATH,
      curve: CURVE_PATH,
      journal: JOURNAL_PATH
    };
    return b`
      <nav class="tabs" aria-label=${t$1(this.hass, "tabs_label")}>
        ${PANEL_TABS.map(
      (tab) => b`<a
            class="tab"
            href=${this._href(paths[tab])}
            aria-current=${tab === current ? "page" : A}
            @click=${(ev) => this._navigate(paths[tab], ev)}
            >${t$1(this.hass, `tab_${tab}`)}</a
          >`
    )}
      </nav>
    `;
  }
  /** Onglets « Équilibrage » et « Loi d'eau » (§8.5, §8.6) : un seul élément, une seule analyse. */
  _renderHeating(tab) {
    const data = this._analysisData();
    if (!data) {
      return this._ready ? this._renderUnavailable() : b`<div class="unavailable">${t$1(this.hass, "loading")}</div>`;
    }
    return b`<danfoss-ally-heating
      .hass=${this.hass}
      .overview=${data.overview}
      .session=${this._heating}
      .nav=${this._nav}
      .tab=${tab}
      .refreshKey=${this._refreshes}
      @note-change=${this._noteChange}
      @volumes-changed=${() => this._journal.volumesChanged()}
    ></danfoss-ally-heating>`;
  }
  /** Depuis un radiateur ou la loi d'eau : le journal s'ouvre sur une saisie déjà remplie. */
  _noteChange(ev) {
    const { kind, head, comparison } = ev.detail;
    this._journal.edit(
      newDraft(this._journal.changes ?? [], this._heating, kind, head, void 0, comparison)
    );
    this._navigate(JOURNAL_PATH);
  }
  /** Onglet « Journal » (§8.7) : réglages faits à la main, et comparaison avant / après. */
  _renderJournal() {
    const data = this._analysisData();
    if (!data) {
      return this._ready ? this._renderUnavailable() : b`<div class="unavailable">${t$1(this.hass, "loading")}</div>`;
    }
    return b`<danfoss-ally-journal
      .hass=${this.hass}
      .overview=${data.overview}
      .rooms=${data.rooms}
      .session=${this._journal}
      .heating=${this._heating}
      .refreshKey=${this._refreshes}
    ></danfoss-ally-journal>`;
  }
  _renderUnavailable() {
    return b`<div class="unavailable">${t$1(this.hass, "overview_unavailable")}</div>`;
  }
  _renderBody(overview) {
    const tot = overview.totals;
    const offline = offlineCount(overview);
    return b`
      ${renderTroubles(this.hass, this._nav, overview)}
      <section class="totals">
        ${renderStat(tot.rooms, t$1(this.hass, "fleet_rooms", { n: tot.rooms }), "")}
        ${renderStat(tot.heads, t$1(this.hass, "fleet_heads", { n: tot.heads }), "")}
        ${tot.gateways > 0 ? (
      // Aucune avec les ponts MQTT, qui n'en publient pas : un « 0 » y ferait croire à une panne.
      renderStat(tot.gateways, t$1(this.hass, "fleet_gateways", { n: tot.gateways }), "")
    ) : A}
        ${renderStat(offline, t$1(this.hass, "fleet_offline"), offline ? "warn" : "")}
        ${renderStat(tot.low_battery, t$1(this.hass, "fleet_low_battery"), tot.low_battery ? "warn" : "")}
        ${renderStat(tot.heating, t$1(this.hass, "fleet_heating"), tot.heating ? "hot" : "")}
        ${renderStat(tot.faults, t$1(this.hass, "fleet_faults", { n: tot.faults }), tot.faults ? "bad" : "")}
        ${renderStat(tot.relays_on, t$1(this.hass, "fleet_relays_on", { n: tot.relays_on }), "")}
      </section>
      ${overview.homes.map((home) => renderHome(this.hass, this._nav, home))}
    `;
  }
  /** Fil d'Ariane : bâtiment (lien) › maison › pièce, ou `last` à la place du niveau courant. */
  _renderCrumbs(trail, last) {
    return b`
      <nav class="crumbs" aria-label=${t$1(this.hass, "nav_breadcrumb")}>
        <a
          class="crumb-link"
          href=${this._href(FLEET_PATH)}
          @click=${(ev) => this._navigate(FLEET_PATH, ev)}
          >${t$1(this.hass, "nav_building")}</a
        >
        ${trail.map((crumb, i3) => {
      const path = crumb.path;
      return b`<span class="crumb-sep" aria-hidden="true">›</span>
            ${path !== void 0 ? b`<a
                  class="crumb-link"
                  href=${this._href(path)}
                  @click=${(ev) => this._navigate(path, ev)}
                  >${crumb.label}</a
                >` : b`<span class="crumb" aria-current=${!last && i3 === trail.length - 1 ? "page" : A}
                  >${crumb.label}</span
                >`}`;
    })}
        ${last ? b`<span class="crumb-sep" aria-hidden="true">›</span>${last}` : A}
      </nav>
    `;
  }
  /** Choix de la pièce, dans le fil d'Ariane : la liste, la précédente et la suivante. */
  _renderRoomPicker(overview, room) {
    const homes = overview.homes.filter((h2) => h2.rooms.length > 0);
    const around = roomNeighbours(overview, room.id);
    const step = (to, key, sign) => {
      const path = roomPath(to.id);
      const label = t$1(this.hass, key, { name: to.name });
      return b`<a
        class="room-step"
        href=${this._href(path)}
        aria-label=${label}
        title=${label}
        @click=${(ev) => this._navigate(path, ev)}
        >${sign}</a
      >`;
    };
    return b`<span class="room-picker">
      <select
        aria-label=${t$1(this.hass, "pick_room")}
        @change=${(ev) => this._pickRoom(ev.target, room.id)}
      >
        ${homes.map((home) => {
      const options = home.rooms.map(
        (r2) => b`<option value=${r2.id} .selected=${r2.id === room.id}>${r2.name}</option>`
      );
      return homes.length > 1 ? b`<optgroup label=${home.name}>${options}</optgroup>` : options;
    })}
      </select>
      ${around ? b`${step(around.previous, "room_previous", "‹")}${step(around.next, "room_next", "›")}` : A}
    </span>`;
  }
  _pickRoom(select, current) {
    const path = roomPath(select.value);
    this._navigate(path);
    if (this._path !== path) {
      select.value = current;
    }
  }
  /** Historique (§8.4), sur des données figées : une relecture de la page ne le relance pas. */
  _renderHistory(overview, roomId) {
    const frozen = this._analysisData();
    const data = findRoom(frozen?.overview ?? null, roomId) ? frozen : { overview, rooms: this._rooms };
    return b`<danfoss-ally-room-history
      .hass=${this.hass}
      .overview=${data.overview}
      .rooms=${data.rooms}
      .roomId=${roomId}
      .view=${this._historyView}
      .refreshKey=${this._refreshes}
    ></danfoss-ally-room-history>`;
  }
  /** Page d'une pièce (§8.2) : son état, son historique, ses consignes et son programme, ses têtes. */
  _renderRoomPage(overview, roomId) {
    if (!overview) {
      return b`${this._renderCrumbs([])}${this._renderUnavailable()}`;
    }
    const found = findRoom(overview, roomId);
    if (!found) {
      return b`${this._renderCrumbs([])}
        <div class="unavailable">${t$1(this.hass, "nav_room_not_found")}</div>
        ${this._unsavedRoom(roomId) ? this._roomCardSlot(roomId) : A}`;
    }
    const { home, room } = found;
    const single = isSingleHead(room);
    const hint = headNameHint(room);
    const climate = climateLine(this.hass, room);
    const mode = this._rooms.find((r2) => r2.id === room.id)?.mode;
    return b`
      ${this._renderCrumbs([{ label: home.name }], this._renderRoomPicker(overview, room))}
      <section class="home room-page">
        <div class="home-head">
          <h2>${room.name}</h2>
          <span class="heads-count">${t$1(this.hass, "nav_heads_n", { n: room.head_count })}</span>
        </div>
        ${hint ? b`<div class="room-sub">${hint}</div>` : A}
        ${climate || mode ? b`<div class="room-now">
              ${climate ? b`<span class="room-climate">${climate}</span>` : A}
              ${mode ? b`<span class="room-sub">${modeLabel(this.hass, mode)}</span>` : A}
            </div>` : A}
        ${renderRoomFlags(this.hass, room, offlineSensors(home, room))}
        ${room.window_blind ? b`<div class="room-sub" title=${t$1(this.hass, "head_window_blind_why")}>
              ${t$1(this.hass, "room_window_blind_n", { n: room.window_blind, total: room.head_count })}
            </div>` : A}
        ${single ? b`<div class="room-sub wrap note">${t$1(this.hass, "nav_single_head_note")}</div>` : A}
      </section>
      ${this._renderHistory(overview, room.id)}
      ${single && !this._unsavedRoom(roomId) ? A : this._roomCardSlot(roomId)}
      ${this._renderRoomElements(home, room)}
      ${single ? A : this._renderEntities(haDeviceId(this.hass, roomDeviceIdent(room.id)), "el_room_entities", false)}
    `;
  }
  /** Résumé d'un capteur de pièce : mesures (si connues), batterie. */
  _sensorFlags(sensor) {
    return b`
      ${sensor.online ? b`<span class="flag ok">${t$1(this.hass, "head_online")}</span>` : b`<span class="flag warn">${t$1(this.hass, "head_offline")}</span>`}
      ${sensor.temperature !== null ? b`<span class="flag"
            >${t$1(this.hass, "el_temperature", { value: roundedReading(this.hass, sensor.temperature) })}</span
          >` : A}
      ${sensor.humidity !== null ? b`<span class="flag"
            >${t$1(this.hass, "el_humidity", { value: roundedReading(this.hass, sensor.humidity, 0) })}</span
          >` : A}
      ${sensor.battery !== null ? b`<span class="flag">${t$1(this.hass, "head_battery", { value: sensor.battery })}</span>` : A}
    `;
  }
  /** Têtes et capteurs de la pièce, chacun un lien vers sa page. */
  _renderRoomElements(home, room) {
    const heads = roomHeads(room, this._rooms);
    const sensors = roomSensors(home, room.id);
    if (heads.length === 0 && sensors.length === 0) {
      return A;
    }
    return b`
      <section class="home">
        <div class="home-head"><h2>${t$1(this.hass, sensors.length > 0 ? "el_elements" : "heads_heading")}</h2></div>
        <div class="rooms">
          ${heads.map((h2) => {
      const path = elementPath(h2.id, room.id);
      const head = h2.head;
      return b`
              <a
                class="room link ${h2.online ? "ok" : "attn"}"
                href=${this._href(path)}
                @click=${(ev) => this._navigate(path, ev)}
              >
                <div class="room-top">
                  <span class="room-name" title=${h2.name}>${h2.name}</span>
                </div>
                <div class="room-sub">${t$1(this.hass, "el_kind_head")}</div>
                <div class="flags">
                  ${h2.online ? b`<span class="flag ok">${t$1(this.hass, "head_online")}</span>` : b`<span class="flag warn">${t$1(this.hass, "head_offline")}</span>`}
                  ${head && head.battery !== null ? b`<span class="flag">${t$1(this.hass, "head_battery", { value: head.battery })}</span>` : A}
                  ${head && isLowBattery(head) ? b`<span class="flag warn">${t$1(this.hass, "head_low_battery")}</span>` : A}
                  ${head && head.valve_opening !== null ? b`<span class="flag">${t$1(this.hass, "head_valve", { value: head.valve_opening })}</span>` : A}
                  ${head?.inconsistent ? b`<span class="flag warn">${t$1(this.hass, "head_inconsistent")}</span>` : A}
                  ${head?.mounting ? b`<span class="flag warn">${t$1(this.hass, "head_mounting")}</span>` : A}
                  ${head?.child_lock ? b`<span class="flag">${t$1(this.hass, "head_child_lock")}</span>` : A}
                  ${head?.window_open ? b`<span class="flag warn">${t$1(this.hass, "head_window_open")}</span>` : A}
                  ${windowBlind(head) ? b`<span class="flag" title=${t$1(this.hass, "head_window_blind_why")}
                        >${t$1(this.hass, "head_window_blind")}</span
                      >` : A}
                  ${(head?.faults ?? []).map(
        (f2) => b`<span class="flag bad">${t$1(this.hass, "head_fault", { code: f2.code })}</span>`
      )}
                </div>
              </a>
            `;
    })}
          ${sensors.map((sensor) => {
      const path = elementPath(sensor.device_id);
      return b`
              <a
                class="room link ${sensor.online ? "ok" : "attn"}"
                href=${this._href(path)}
                @click=${(ev) => this._navigate(path, ev)}
              >
                <div class="room-top">
                  <span class="room-name" title=${sensor.name}>${sensor.name}</span>
                </div>
                <div class="room-sub">${t$1(this.hass, "el_kind_sensor")}</div>
                <div class="flags">${this._sensorFlags(sensor)}</div>
              </a>
            `;
    })}
        </div>
      </section>
    `;
  }
  /** Page d'un élément (§8.2) : fil d'Ariane, état connu, entités de son appareil HA. */
  _renderElementPage(overview, deviceId) {
    if (!overview) {
      return b`${this._renderCrumbs([])}${this._renderUnavailable()}`;
    }
    const el = findElement(overview, this._rooms, deviceId);
    if (!el) {
      return b`${this._renderCrumbs([])}
        <div class="unavailable">${t$1(this.hass, "nav_element_not_found")}</div>`;
    }
    const trail = [{ label: el.home.name }];
    if (el.kind === "head") {
      trail.push({ label: el.room.name, path: roomPath(el.room.id) });
    } else if (el.kind === "sensor" && el.room) {
      trail.push({ label: el.room.name, path: roomPath(el.room.id) });
    }
    trail.push({ label: el.name });
    const kindKey = {
      head: "el_kind_head",
      sensor: "el_kind_sensor",
      relay: "el_kind_relay",
      gateway: "el_kind_gateway"
    }[el.kind];
    return b`
      ${this._renderCrumbs(trail)}
      <section class="home room-page">
        <div class="home-head">
          <h2>${el.name}</h2>
          <span class="heads-count">${t$1(this.hass, kindKey)}</span>
        </div>
        <div class="flags">${this._elementFlags(el)}</div>
      </section>
      ${el.kind === "relay" ? this._renderRelayRooms(el.relay) : A}
      ${el.kind === "sensor" ? this._renderSensorRoom(el.sensor) : A}
      ${this._renderEntities(
      haDeviceId(this.hass, el.id),
      "el_state",
      true,
      el.kind === "head" ? el.head : null
    )}
    `;
  }
  /**
   * Pièces d'un relais. Avec la liste complète (`rooms`, backend récent) : chaque pièce,
   * liée ou non, et — si le pont annonce `room_link` et que l'utilisateur est
   * administrateur — un bouton pour la lier / délier. Sinon, les noms des pièces liées
   * (backend plus ancien), en texte. Rien si le backend ne donne rien.
   */
  _renderRelayRooms(relay) {
    if (relay.rooms !== void 0 && relay.rooms.length > 0) {
      return this._renderRelayRoomList(relay);
    }
    const names = relay.linked_room_names ?? [];
    if (names.length === 0) {
      return A;
    }
    return b`
      <section class="home">
        <div class="home-head">
          <h2>${t$1(this.hass, "el_relay_rooms")}</h2>
          <span class="heads-count">${names.length}</span>
        </div>
        <div class="flags">${names.map((name) => b`<span class="flag">${name}</span>`)}</div>
      </section>
    `;
  }
  /** Le relais accepte un geste maintenant : pont qui annonce `room_link` + administrateur. */
  _relayWritable(relay) {
    return relay.room_link_writable === true && this.hass?.user?.is_admin === true;
  }
  _renderRelayRoomList(relay) {
    const writable = this._relayWritable(relay);
    const rows = relayRoomRows(relay, writable, this._relayPending);
    return b`
      <section class="home">
        <div class="home-head">
          <h2>${t$1(this.hass, "relay_rooms_all")}</h2>
          <span class="heads-count"
            >${t$1(this.hass, "rooms_linked", { n: rows.filter((r2) => r2.linked).length })}</span
          >
        </div>
        ${writable ? b`<div class="relay-warning" role="note">${t$1(this.hass, "relay_rooms_warning")}</div>` : b`<div class="room-sub wrap note">${t$1(this.hass, "relay_rooms_read_only")}</div>`}
        ${this._relayNote ? b`<div class="relay-note" role="alert">${this._relayNote}</div>` : A}
        <ul class="relay-room-list">
          ${rows.map(
      (row) => b`
              <li class="relay-room ${row.linked ? "linked" : ""}">
                <span class="relay-room-name">${row.name ?? row.room_id}</span>
                <span class="flag ${row.linked ? "ok" : ""}"
                  >${t$1(this.hass, row.linked ? "relay_room_linked" : "relay_room_unlinked")}</span
                >
                ${row.pending ? b`<span class="flag warn">${t$1(this.hass, "relay_room_pending")}</span>` : A}
                ${writable && row.last_linked ? b`<span class="room-sub">${t$1(this.hass, "relay_room_last")}</span>` : A}
                ${row.action ? b`<button
                      class="relay-room-action"
                      @click=${() => void this._toggleRelayRoom(relay, row)}
                    >
                      ${t$1(this.hass, row.action === "link" ? "relay_room_link" : "relay_room_unlink")}
                    </button>` : A}
              </li>
            `
    )}
        </ul>
      </section>
    `;
  }
  /**
   * Lie / délie une pièce : confirmation, envoi au pont, puis relecture de la vue
   * d'ensemble jusqu'à ce que `bridge/relays` montre l'état demandé (ou délai dépassé).
   * Rien n'est affiché comme fait avant cette relecture.
   */
  async _toggleRelayRoom(relay, room) {
    if (!this.hass || this._relayPending !== null || !this._relayWritable(relay)) {
      return;
    }
    const linked2 = !room.linked;
    const question = t$1(this.hass, linked2 ? "relay_rooms_confirm_link" : "relay_rooms_confirm_unlink", {
      room: room.name ?? room.room_id,
      relay: relay.name
    });
    if (typeof globalThis.confirm !== "function" || !globalThis.confirm(question)) {
      return;
    }
    this._relayNote = null;
    try {
      await linkRelayRoom(this.hass, relay.device_id, room.room_id, linked2);
    } catch (err) {
      this._relayNote = t$1(this.hass, "relay_rooms_error", {
        message: err instanceof Error ? err.message : String(err)
      });
      return;
    }
    const pending = { relay: relay.device_id, room_id: room.room_id, linked: linked2 };
    this._relayPending = pending;
    try {
      for (let i3 = 0; i3 < RELAY_WATCH_TRIES; i3 += 1) {
        await this._sleep(RELAY_WATCH_MS);
        await this._live.read();
        if (this._overview && !this._overviewFailed) {
          if (pendingConfirmed(this._overview, pending)) {
            return;
          }
        }
      }
      this._relayNote = t$1(this.hass, "relay_rooms_timeout");
    } finally {
      this._relayPending = null;
    }
  }
  /** Le capteur accepte un geste maintenant : pont qui annonce `sensor_room` + administrateur. */
  _sensorWritable(sensor) {
    return sensor.room_writable === true && this.hass?.user?.is_admin === true;
  }
  /**
   * Pièce Danfoss d'un capteur servi par le pont cloud (`bridge/sensor_rooms`) : la pièce
   * relue par le pont et, si le pont annonce `sensor_room` et que l'utilisateur est
   * administrateur, les gestes possibles (placer ou déplacer dans une pièce sans capteur, ou
   * retirer).
   * Rien si le backend ne publie pas la pièce Danfoss du capteur.
   */
  _renderSensorRoom(sensor) {
    if (sensor.cloud_room === void 0) {
      return A;
    }
    const writable = this._sensorWritable(sensor);
    const action = sensorRoomAction(sensor, writable, this._sensorPending);
    const choices = sensorRoomChoices(sensor);
    const pending = this._sensorPending?.sensor === sensor.device_id;
    const current = sensor.cloud_room;
    return b`
      <section class="home">
        <div class="home-head">
          <h2>${t$1(this.hass, "sensor_room_title")}</h2>
          <span class="heads-count"
            >${current ? current.name ?? current.room_id : t$1(this.hass, "sensor_room_none")}</span
          >
        </div>
        ${writable ? b`<div class="relay-warning" role="note">${t$1(this.hass, "sensor_room_warning")}</div>` : b`<div class="room-sub wrap note">${t$1(this.hass, "sensor_room_read_only")}</div>`}
        ${this._sensorNote ? b`<div class="relay-note" role="alert">${this._sensorNote}</div>` : A}
        ${pending ? b`<span class="flag warn">${t$1(this.hass, "relay_room_pending")}</span>` : A}
        ${action === "remove" ? b`<button
              class="relay-room-action"
              @click=${() => void this._changeSensorRoom(sensor, null)}
            >
              ${t$1(this.hass, "sensor_room_remove")}
            </button>` : A}
        ${action !== null && choices.length > 0 ? b`<div class="sensor-room-pick">
              <select
                aria-label=${t$1(this.hass, "sensor_room_title")}
                @change=${(ev) => {
      this._sensorChoice = ev.target.value;
    }}
              >
                <option value="" .selected=${this._sensorChoice === ""}>
                  ${t$1(this.hass, "sensor_room_choose")}
                </option>
                ${choices.map(
      (room) => b`<option value=${room.room_id} .selected=${this._sensorChoice === room.room_id}>
                      ${room.name ?? room.room_id}
                    </option>`
    )}
              </select>
              <button
                class="relay-room-action"
                ?disabled=${!choices.some((room) => room.room_id === this._sensorChoice)}
                @click=${() => void this._changeSensorRoom(sensor, this._sensorChoice)}
              >
                ${t$1(this.hass, action === "remove" ? "sensor_room_move" : "sensor_room_assign")}
              </button>
            </div>` : A}
        ${action === "assign" && choices.length === 0 ? b`<div class="room-sub wrap note">${t$1(this.hass, "sensor_room_no_choice")}</div>` : A}
      </section>
    `;
  }
  /**
   * Place le capteur dans une pièce (`roomId`) ou l'en retire (`null`) : confirmation, envoi
   * au pont, puis relecture de la vue d'ensemble jusqu'à ce que `bridge/sensor_rooms` montre
   * la pièce demandée (ou délai dépassé). Rien n'est affiché comme fait avant cette relecture.
   */
  async _changeSensorRoom(sensor, roomId) {
    if (!this.hass || this._sensorPending !== null || !this._sensorWritable(sensor)) {
      return;
    }
    if (roomId === "") {
      return;
    }
    const target = roomId === null ? sensor.cloud_room : sensor.cloud_rooms?.find((r2) => r2.room_id === roomId);
    const roomName = target ? target.name ?? target.room_id : roomId ?? "";
    const moving = roomId !== null && sensor.cloud_room;
    const question = t$1(
      this.hass,
      roomId === null ? "sensor_room_confirm_remove" : moving ? "sensor_room_confirm_move" : "sensor_room_confirm_assign",
      {
        sensor: sensor.name,
        room: roomName,
        from: sensor.cloud_room ? sensor.cloud_room.name ?? sensor.cloud_room.room_id : ""
      }
    );
    if (typeof globalThis.confirm !== "function" || !globalThis.confirm(question)) {
      return;
    }
    this._sensorNote = null;
    try {
      await setSensorRoom(this.hass, sensor.device_id, roomId);
    } catch (err) {
      this._sensorNote = t$1(this.hass, "relay_rooms_error", {
        message: err instanceof Error ? err.message : String(err)
      });
      return;
    }
    const pending = { sensor: sensor.device_id, room_id: roomId };
    this._sensorPending = pending;
    try {
      for (let i3 = 0; i3 < RELAY_WATCH_TRIES; i3 += 1) {
        await this._sleep(RELAY_WATCH_MS);
        await this._live.read();
        if (this._overview && !this._overviewFailed) {
          if (sensorPendingConfirmed(this._overview, pending)) {
            this._sensorChoice = "";
            return;
          }
        }
      }
      this._sensorNote = t$1(this.hass, "sensor_room_timeout");
    } finally {
      this._sensorPending = null;
    }
  }
  /** État connu d'un élément, tiré de `overview` / `rooms` (jamais supposé). */
  _elementFlags(el) {
    const online = el.online ? b`<span class="flag ok">${t$1(this.hass, "head_online")}</span>` : b`<span class="flag warn">${t$1(this.hass, "head_offline")}</span>`;
    if (el.kind === "sensor") {
      return this._sensorFlags(el.sensor);
    }
    if (el.kind === "relay") {
      return b`${online}
        ${el.online && el.relay.on !== null ? b`<span class="flag ${el.relay.on ? "hot" : ""}"
              >${t$1(this.hass, el.relay.on ? "relay_on" : "relay_off")}</span
            >` : A}
        ${el.relay.linked_rooms !== null ? b`<span class="flag"
              >${t$1(this.hass, "rooms_linked", { n: el.relay.linked_rooms })}</span
            >` : A}`;
    }
    if (el.kind === "gateway") {
      const gw = el.gateway;
      return b`${online}
        ${gw.head_count !== void 0 || gw.relay_count !== void 0 ? b`<span class="flag"
              >${t$1(this.hass, "el_carries", {
        heads: t$1(this.hass, "nav_heads_n", { n: gw.head_count ?? 0 }),
        relays: t$1(this.hass, "el_relays_n", { n: gw.relay_count ?? 0 })
      })}</span
            >` : A}`;
    }
    const head = el.head;
    if (!head) {
      return b`${online}`;
    }
    const room = this._rooms.find((r2) => r2.id === el.room.id);
    return b`${online}
      <span class="flag">${modeLabel(this.hass, headMode(head, room))}</span>
      ${head.schedule_active === null || heldByHoliday(head, room) ? A : b`<span class="flag ${head.schedule_active ? "" : "warn"}"
            >${t$1(this.hass, head.schedule_active ? "head_schedule_on" : "head_schedule_off")}</span
          >`}
      ${head.inconsistent ? b`<span class="flag warn">${t$1(this.hass, "head_inconsistent")}</span>` : A}
      ${head.mounting ? b`<span class="flag warn">${t$1(this.hass, "head_mounting")}</span>` : A}
      ${head.battery !== null ? b`<span class="flag">${t$1(this.hass, "head_battery", { value: head.battery })}</span>` : A}
      ${head.valve_opening !== null ? b`<span class="flag">${t$1(this.hass, "head_valve", { value: head.valve_opening })}</span>` : A}
      ${head.heat_request === null && !head.valve_exercise ? A : b`<span class="flag ${head.heat_request && !head.valve_exercise ? "hot" : ""}"
            >${t$1(
      this.hass,
      head.valve_exercise ? "valve_exercise" : head.heat_request ? "el_heat_request" : "el_no_heat_request"
    )}</span
          >`}
      ${head.window_open === null || windowBlind(head) ? A : b`<span class="flag ${head.window_open ? "warn" : ""}"
            >${t$1(this.hass, head.window_open ? "head_window_open" : "el_window_closed")}</span
          >`}
      ${windowBlind(head) ? b`<span class="flag" title=${t$1(this.hass, "head_window_blind_why")}
            >${t$1(this.hass, "head_window_blind")}</span
          >` : A}
      ${head.child_lock ? b`<span class="flag">${t$1(this.hass, "head_child_lock")}</span>` : A}
      ${head.faults.map(
      (f2) => b`<span class="flag bad" title=${f2.action ?? ""}
            >${t$1(this.hass, "head_fault", { code: f2.code })}${f2.label ? ` — ${f2.label}` : ""}</span
          >`
    )}`;
  }
  /**
   * Entités d'un appareil HA, par groupe. `explain` : dit pourquoi il n'y a rien (pas
   * d'appareil, pas d'entité) ; sinon la section est simplement absente.
   */
  _renderEntities(deviceId, titleKey, explain, head = null) {
    const groups = deviceId ? withHeadReadings(this.hass, deviceEntities(this.hass, deviceId), head) : null;
    if (!groups || entityCount(groups) === 0) {
      return explain ? b`<div class="unavailable">
            ${t$1(this.hass, deviceId ? "el_no_entities" : "el_no_device")}
          </div>` : A;
    }
    const list = b`
      <div class="room-sub wrap">${t$1(this.hass, "el_entities_hint")}</div>
      ${ENTITY_GROUPS.filter((g2) => groups[g2].length > 0).map(
      (g2) => b`
          <section class="home">
            <div class="home-head"><h2>${t$1(this.hass, `el_group_${g2}`)}</h2></div>
            <div class="ent-list">${groups[g2].map((row) => this._renderEntityRow(row))}</div>
          </section>
        `
    )}
    `;
    return titleKey === "el_room_entities" ? b`<details class="entities">
          <summary>${t$1(this.hass, titleKey)}</summary>
          ${list}
        </details>` : list;
  }
  _renderEntityRow(row) {
    const stateObj = this.hass?.states?.[row.entity_id];
    const value = !row.available ? t$1(this.hass, "el_unavailable") : row.text !== void 0 ? row.text : stateObj && this.hass?.formatEntityState ? this.hass.formatEntityState(stateObj) : row.unit && Number.isFinite(Number(row.state)) ? `${numberText(this.hass, Number(row.state), 2)} ${row.unit}` : `${row.state}${row.unit ? ` ${row.unit}` : ""}`;
    return b`
      <button
        class="ent-row ${row.available ? "" : "ent-off"}"
        @click=${() => this._moreInfo(row.entity_id)}
      >
        <span class="ent-name">${row.name}</span>
        <span class="ent-state">${value}</span>
      </button>
    `;
  }
  /** Ouvre la fenêtre d'entité de Home Assistant (lecture, et réglage par l'entité elle-même). */
  _moreInfo(entityId) {
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        detail: { entityId },
        bubbles: true,
        composed: true
      })
    );
  }
  /**
   * Carte pièce de la page : une seule instance par pièce affichée (créée à la main car
   * sa configuration passe par `setConfig`), à qui `hass` est repassé à chaque rendu.
   */
  _roomCardSlot(roomId) {
    return b`<div class="room-card-slot">${this._embeddedRoomCard(roomId)}</div>`;
  }
  /** Programme modifié dans la carte de cette pièce : elle reste, même si la pièce a disparu. */
  _unsavedRoom(roomId) {
    return this._roomCardId === roomId && this._roomCard?.unsaved === true;
  }
  _embeddedRoomCard(roomId) {
    if (typeof document === "undefined") {
      return A;
    }
    if (!this._roomCard || this._roomCardId !== roomId) {
      const card = document.createElement("danfoss-ally-room-card");
      card.inPanel = true;
      card.setConfig({ room_id: roomId });
      this._roomCard = card;
      this._roomCardId = roomId;
    }
    this._roomCard.hass = this.hass;
    return this._roomCard;
  }
  _renderOtherAreas() {
    return renderOtherAreas(this.hass, this._rooms);
  }
};
DanfossAllyPanel.styles = panelStyles;
__decorateClass([
  n2({ attribute: false })
], DanfossAllyPanel.prototype, "hass", 2);
__decorateClass([
  n2({ type: Boolean })
], DanfossAllyPanel.prototype, "narrow", 2);
__decorateClass([
  n2({ attribute: false })
], DanfossAllyPanel.prototype, "route", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_overview", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_rooms", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_loaded", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_refreshing", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_showOtherAreas", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_path", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_ready", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_overviewAt", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_roomsAt", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_overviewFailed", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_roomsFailed", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_refreshes", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_relayPending", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_relayNote", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_sensorPending", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_sensorNote", 2);
__decorateClass([
  r$1()
], DanfossAllyPanel.prototype, "_sensorChoice", 2);
DanfossAllyPanel = __decorateClass([
  customElement("danfoss-ally-panel")
], DanfossAllyPanel);
const OTHER_AREAS_KEY = "danfoss-ally-panel.show-other-areas";
function readShowOtherAreas() {
  try {
    return globalThis.localStorage?.getItem(OTHER_AREAS_KEY) === "1";
  } catch {
    return false;
  }
}
function writeShowOtherAreas(show) {
  try {
    globalThis.localStorage?.setItem(OTHER_AREAS_KEY, show ? "1" : "0");
  } catch {
  }
}
const DOC_URL = "https://github.com/aghulas/ha-danfoss-ally";
const CARDS = [
  {
    type: "danfoss-ally-schedule-card",
    // Libellés bilingues courts (le frontend HA ne localise pas encore ces entrées).
    name: "Danfoss Ally — Programme / Schedule",
    description: "Programme hebdomadaire d'une pièce Danfoss Ally (cloud). / Weekly schedule of a Danfoss Ally room.",
    preview: false,
    documentationURL: DOC_URL
  },
  {
    type: "danfoss-ally-room-card",
    name: "Danfoss Ally — Pièce / Room",
    description: "Une pièce Danfoss Ally ou une zone (tout thermostat) : climat, programme, têtes et actions. / A Danfoss Ally room or an area (any thermostat): climate, schedule, thermostats and actions.",
    preview: false,
    documentationURL: DOC_URL
  }
];
window.customCards = window.customCards ?? [];
for (const card of CARDS) {
  if (!window.customCards.some((c2) => c2.type === card.type)) {
    window.customCards.push(card);
  }
}
console.info(
  `%c DANFOSS-ALLY-CLOUD %c ${CARD_VERSION} `,
  "color:#fff;background:#e2001a;font-weight:700",
  "color:#e2001a;background:#fff"
);
