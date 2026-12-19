import { Motif } from '../../shared/components/Motif'
import { TorchLayer } from '../../shared/vfx/TorchLayer'

/** 静态示意：不伪装成当前浏览器的状态，也不渲染无实际作用的开关。 */
export function PopupIllustration({ version }: { version: string }) {
  return (
    <figure className="ext-popup" aria-labelledby="popup-caption">
      <div className="ext-popup__panel" data-vfx-torch="">
        <TorchLayer />
        <div className="ext-popup__brand">
          <Motif symbol="gem" className="pt-attr-ext" />
          <b>PoE2 中文助手</b>
          <small>非官方</small>
          <span>国服简体</span>
        </div>
        <div className="ext-popup__status">
          <b>Craft of Exile</b>
          <span>站点设置</span>
        </div>
        <div className="ext-popup__rows">
          <span>中文</span>
          <span>中英对照</span>
          <span>英文</span>
        </div>
      </div>
      <figcaption id="popup-caption">扩展弹窗示意 · CoE · v{version}</figcaption>
    </figure>
  )
}
