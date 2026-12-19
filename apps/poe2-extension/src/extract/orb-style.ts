// 与工具栏同一套星标和控件。只在扩展自己的 Shadow DOM 中应用。
export const style = `
:host{all:initial;position:fixed;z-index:2147483646;font:14px/1.55 system-ui,"Microsoft YaHei",sans-serif;color:#f4eada;color-scheme:dark;--gap:6px}
:host([hidden]),[hidden]{display:none!important}
*{box-sizing:border-box}
button{font:inherit;color:inherit;cursor:pointer;border:1px solid #736247;border-radius:2px;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:0;min-height:34px;padding:5px 10px;background:linear-gradient(#37332c,#26231f);box-shadow:inset 0 1px #ffe1a018;overflow-wrap:anywhere}
button:hover{border-color:#d8b375}
button:active{translate:0 1px}
button:focus-visible,input:focus-visible{outline:2px solid #ffda8a;outline-offset:1px;z-index:1}
svg{display:block;flex:none}
.accent{background:linear-gradient(#a63226,#8d2119 32%,#67130f 86%,#751e16);border-color:#dcb376;color:#fff7e8;box-shadow:inset 0 1px #ffd59646,inset 0 -1px #27030255}
.wrap{position:relative;display:flex;flex-direction:row-reverse;align-items:center;gap:var(--gap);padding:0 4px;max-width:100vw;width:max-content}
.wrap.left{flex-direction:row}
.ball,.tool,.close{background:none;border-color:transparent;box-shadow:none;padding:0;color:#efc982}
.ball{min-width:42px;min-height:38px;flex:none;flex-direction:column;gap:0;touch-action:none;user-select:none;overflow:hidden}
.ball:is(:hover,:active){border-color:transparent}
.ball svg{width:34px;height:34px;filter:drop-shadow(0 2px 3px #0009);transition:transform .14s ease-out}
.wrap:not(.open,.stay,.full,.drag,:focus-within) .ball:not(:hover) svg{transform:translateX(60%)}
.wrap.left:not(.open,.stay,.full,.drag,:focus-within) .ball:not(:hover) svg{transform:translateX(-60%)}
.drag .ball{cursor:grabbing}
.face{font:12px/1.42 system-ui;color:#ffe3a2;background:#211b13;border:1px solid #7c603c;border-radius:3px;padding:1px 4px;margin-top:-3px;z-index:1;font-variant-numeric:tabular-nums}
.face:empty{display:none}
.tool{position:absolute;top:100%;right:5px;width:35px;min-height:26px;opacity:0;pointer-events:none}
.left .tool{left:5px;right:auto}
.tool:focus-visible,.close:hover{opacity:1;background:#30271d}
.bar,.panel{display:flex;flex-wrap:wrap;align-items:center;gap:var(--gap);background:linear-gradient(#2b241d,#171513);border:1px solid #89704a;box-shadow:0 6px 22px #0006;max-width:calc(100vw - 92px);justify-content:flex-end;font-size:13px}
.bar{padding:5px;max-height:calc(100vh - 16px);overflow:auto}
.bar button{padding-inline:9px}
.bar .close{width:28px;min-height:28px;padding:3px}
.hint{color:#ffda8d;background:linear-gradient(115deg,#30291f,#1b1611);border-color:#866742;box-shadow:0 4px 20px #06040080;font-size:13px;padding-inline:12px}
.panel{width:min(342px,calc(100vw - 16px));max-width:calc(100vw - 16px);padding:13px 14px;gap:10px;line-height:1.55;max-height:calc(100vh - 22px);overflow:auto;overflow-wrap:anywhere;background:linear-gradient(132deg,#2e271e,#1c1814 72%);box-shadow:0 10px 26px #07060599;border-radius:6px}
.panel p,.panel strong,.panel label{white-space:pre-line;width:100%;margin:0}
.panel strong{font-size:15px;color:#ffe6b6}
.panel label{display:flex;align-items:center;gap:7px;cursor:pointer}
.panel input{width:17px;height:17px;accent-color:#c9a25c;margin:0}
.panel button{min-width:min(72px,100%);font-size:14px}
.wrap:has(.panel:not([hidden]))>:not(.panel){display:none}
@media(max-width:540px){.bar{gap:4px;padding:4px}.bar button{padding-inline:5px}}
@media(pointer:coarse){.tool{position:static;opacity:1;pointer-events:auto;background:#191714;border-color:#795f3c}.wrap button,.bar .close,.panel label{min-width:44px;min-height:44px}.wrap:has(.tool:not([hidden])) .hint{max-width:calc(100vw - 145px)}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
@media(forced-colors:active){button,.bar,.panel{border:1px solid ButtonText}}
`
