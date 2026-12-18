// 阅读原型 v2。浮球和工具栏共享一个连续命中区域。
export const style = `
:host{all:initial;position:fixed;z-index:2147483646;font:13px/1.45 system-ui,"Microsoft YaHei",sans-serif;color:#f7f7fc;color-scheme:dark;--size:38px;--shift:50%;--in:-9px;--edge:#ffffff26;--surface:#242427;--hover:#ffffff12;--gold:#ffe0a0}
:host([hidden]),[hidden]{display:none!important}
*{box-sizing:border-box}
button{font:inherit;color:inherit;background:none;border:none;border-radius:5px;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;min-height:30px;padding:5px 8px;cursor:pointer;gap:6px}
button:hover{background:var(--hover);color:var(--gold)}
button:focus-visible,input:focus-visible{outline:2px solid #ffdb87;outline-offset:-2px}
.wrap{position:relative;width:var(--size)}
.left{--shift:-50%;--in:9px}
.ball{width:var(--size);height:var(--size);border-radius:50%;padding:0;position:relative;touch-action:none;user-select:none;background:radial-gradient(ellipse at 35% 10%,#413932,#211e20 65%);color:#ffe3a7;box-shadow:0 2px 9px #0005,inset 0 0 0 1px #d2ad6e,inset 0 0 0 3px #211e20;opacity:.74;transform:translateX(var(--shift));transition:transform .14s ease-out,opacity .16s}
:is(.open,.full,.stay,.drag) .ball,.ball:focus-visible{transform:translateX(var(--in));opacity:1}
.ball:before{content:'';position:absolute;inset:0 -9px 0 auto;width:11px}
.left .ball:before{left:-9px;right:auto}
.drag .ball{transition:none;cursor:grabbing}
.ball span{display:grid;place-items:center;position:absolute;inset:0;transition:opacity .12s;font-weight:600}
.star{font:23px Georgia,serif}
.face,.wrap:is(.open,.full,.stay,.drag,:focus-within) .star{opacity:0}
.wrap:is(.open,.full,.stay,.drag,:focus-within) .face{opacity:1}
.ball[data-mark]:after{content:attr(data-mark);position:absolute;left:0;top:-2px;background:#ffd379;color:#211d19;min-width:8px;height:8px;border-radius:50%;border:2px solid #211d19;line-height:10px}
.left .ball[data-mark]:after{left:auto;right:0}
.ball[data-mark="…"]:after{width:16px;height:16px;top:-6px}
.ball.progress{background:radial-gradient(circle,#252023 61%,transparent 63%),conic-gradient(#ffda8b var(--percent),#655645 0);box-shadow:0 2px 9px #0005}
.bar,.panel{position:absolute;right:calc(100% + 16px);background:linear-gradient(180deg,var(--hover),transparent 65%),var(--surface);border:1px solid var(--edge);border-radius:8px;box-shadow:0 4px 10px #0002,0 13px 36px #0004;max-width:calc(100vw - 70px);width:max-content;padding:4px}
.bar{display:flex;align-items:center;flex-wrap:wrap;gap:2px;top:50%;transform:translateY(-50%)}
.bar:after{content:'';position:absolute;inset:0 -16px 0 auto;width:16px}
.left :is(.bar,.panel){left:calc(100% + 16px);right:auto}
.left .bar:after{left:-16px}
.panel{top:calc(100% + 14px);padding:8px;min-width:min(196px,60vw);overflow:auto;max-height:calc(50vh - 42px);overflow-wrap:anywhere}
.panel.up{top:auto;bottom:calc(100% + 14px)}
.panel p{white-space:pre-line;max-width:min(245px,60vw);margin:6px 8px 10px}
.panel button,.panel label{display:flex;justify-content:flex-start;width:100%;padding:7px 9px}
.panel button{white-space:normal;text-align:left}
.accent{color:var(--gold);font-variant-numeric:tabular-nums}
.panel .accent{background:var(--hover)}
@media(pointer:coarse){.wrap{--size:44px}button{min-width:44px;min-height:44px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
@media(forced-colors:active){button,.bar,.panel{border:1px solid ButtonText}}
`
