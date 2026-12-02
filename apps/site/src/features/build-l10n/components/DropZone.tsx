// 文件输入（spec §6.4.1、§6.4.2）：rail 是侧栏常驻的紧凑态（pt-droprail，可见部分只有按钮与“或粘贴内容”）；
// hero 是主区的大号拖放区（pt-dropzone）。“选择 .build 文件”始终是 <label for="file-input">，
// 真正获得焦点的是视觉隐藏的 #file-input，焦点环由 ui-theme 画在这个 label 上。
import { type ChangeEvent, type DragEvent, useRef, useState } from 'react'
import { Icon } from '../../../shared/components/Icon'
import { PtForgeButton } from '../../../shared/components/PtForgeButton'

export interface DropZoneProps {
  /** rail = 紧凑态；hero = 空态大号引导区；drawer = 导入后全宽双栏追加与粘贴抽屉 */
  variant?: 'rail' | 'hero' | 'drawer'
  /**
   * 只对 hero：true 时“选择 .build 文件”是本路由唯一的 pt-forge-btn（构筑空态），信任说明移到 EmptyState 脚注；
   * false 时是默认 pt-btn，信任说明留在拖放区内（词典失败且没有文件，spec §6.4.1）
   */
  forge?: boolean
  /** 受控粘贴草稿（用于追加抽屉收起再展开时保留未提交文本）；省略时退回内部 state */
  draft?: string
  onDraftChange?(next: string): void
  onFiles(files: File[]): void
  onPaste(text: string): void
}

export function DropZone({
  variant = 'rail',
  forge = false,
  draft: controlledDraft,
  onDraftChange,
  onFiles,
  onPaste,
}: DropZoneProps) {
  const [innerDraft, setInnerDraft] = useState('')
  const draft = controlledDraft ?? innerDraft
  const updateDraft = (next: string) => {
    if (onDraftChange !== undefined) onDraftChange(next)
    else setInnerDraft(next)
  }
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [over, setOver] = useState(false)

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const list = event.target.files
    if (list !== null && list.length > 0) onFiles([...list])
    event.target.value = ''
  }
  const drop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    setOver(false)
    if (event.dataTransfer.files.length > 0) onFiles([...event.dataTransfer.files])
  }
  const submitPaste = () => {
    const text = draft.trim()
    if (text === '') return
    onPaste(text)
    updateDraft('')
    // 按钮随草稿清空转为 disabled，立刻把焦点交回输入框避免键盘焦点落到 document.body
    textareaRef.current?.focus()
  }
  const hero = variant === 'hero'
  const drawer = variant === 'drawer'
  const dragProps = {
    onDragOver: (event: DragEvent<HTMLElement>) => {
      event.preventDefault()
      setOver(true)
    },
    onDragLeave: () => setOver(false),
    onDrop: drop,
  }
  const chooser =
    hero && forge ? (
      <PtForgeButton as="label" htmlFor="file-input">
        <span>
          选择 <span className="pt-ext">.build</span> 文件
        </span>
      </PtForgeButton>
    ) : (
      <label
        className={hero || drawer ? 'pt-btn' : 'pt-btn pt-btn--quiet pt-btn--block'}
        htmlFor="file-input"
      >
        选择 .build 文件
      </label>
    )
  const input = (
    <input
      id="file-input"
      type="file"
      multiple
      accept=".build,application/json"
      onChange={pick}
      className="visually-hidden"
    />
  )
  // 导入后的全宽追加抽屉：左侧拖放/选文件，右侧常开宽屏粘贴井（桌面 ≥520px，杜绝 186px 窄框与二次点击摩擦）
  if (drawer) {
    return (
      <section
        className={
          over
            ? 'pt-droprail pt-forge-well build-drawer__drop build-drawer__drop--over'
            : 'pt-droprail pt-forge-well build-drawer__drop'
        }
        aria-label="文件输入"
        {...dragProps}
      >
        <div className="build-drawer__file-col">
          <div className="build-drawer__head">
            <Icon name={over ? 'drop' : 'upload'} size={24} className="app__drop-icon" />
            <div>
              <p className="build-drawer__title">
                {over ? '松手即可追加导入' : '拖入或选择更多 .build 文件'}
              </p>
              <p className="build-drawer__hint">支持多文件同时导入，同构筑自动归组按阶段排序</p>
            </div>
          </div>
          <div className="build-drawer__pick">
            {chooser}
            {input}
          </div>
        </div>
        <div className="build-drawer__paste-col">
          <label className="build-drawer__paste-label" htmlFor="build-drawer-paste">
            或直接粘贴 <code className="build-code">.build</code>（JSON）内容
          </label>
          <textarea
            ref={textareaRef}
            id="build-drawer-paste"
            className="pt-textarea build-drawer__textarea"
            aria-label="粘贴 .build 内容"
            rows={5}
            placeholder="把 .build 文件的 JSON 内容粘贴到这里，点击下方按钮追加解析"
            value={draft}
            onChange={(event) => updateDraft(event.target.value)}
          />
          <div className="build-drawer__paste-actions">
            <button
              type="button"
              className="pt-btn pt-btn--gold"
              onClick={submitPaste}
              disabled={draft.trim() === ''}
            >
              添加粘贴内容
            </button>
            {draft.trim() !== '' && (
              <button
                type="button"
                className="pt-btn pt-btn--quiet pt-btn--sm"
                onClick={() => {
                  updateDraft('')
                  textareaRef.current?.focus()
                }}
              >
                清空
              </button>
            )}
          </div>
        </div>
      </section>
    )
  }
  // 粘贴入口收进折叠：拖拽与“选择文件”才是主路径。原生 <details>，键盘与展开状态由浏览器给
  const paste = (
    <details className="app__paste">
      <summary className="pt-textbtn">
        或粘贴内容
        <Icon name="chevron-down" size={18} />
      </summary>
      <div className="app__paste-body">
        <textarea
          ref={textareaRef}
          className="pt-textarea"
          aria-label="粘贴 .build 内容"
          rows={hero ? 3 : 4}
          placeholder="把 .build 文件内容粘贴到这里"
          value={draft}
          onChange={(event) => updateDraft(event.target.value)}
        />
        <button
          type="button"
          className="pt-btn pt-btn--quiet"
          onClick={submitPaste}
          disabled={draft.trim() === ''}
        >
          添加粘贴内容
        </button>
      </div>
    </details>
  )
  if (!hero) {
    return (
      <section
        className={over ? 'pt-droprail app__rail app__rail--over' : 'pt-droprail app__rail'}
        aria-label="文件输入"
        {...dragProps}
      >
        {chooser}
        {input}
        {paste}
      </section>
    )
  }
  return (
    <section
      className={over ? 'pt-dropzone pt-dropzone--over app__drop' : 'pt-dropzone app__drop'}
      aria-label="文件输入"
      {...dragProps}
    >
      <div className="app__drop-head">
        {/* 拖拽悬停时图标从“箭头朝上”换成“箭头朝下入托盘”：非颜色的状态冗余 */}
        <Icon name={over ? 'drop' : 'upload'} size={40} className="app__drop-icon" />
        <p className="app__drop-title">{over ? '松手即可导入' : '把 .build 文件拖到这里'}</p>
      </div>
      <div className="app__drop-body">
        {chooser}
        {input}
        <p className="app__drop-hint">支持一次拖入多个文件 · 也可以粘贴文件内容</p>
        {paste}
        {!forge && (
          <p className="app__drop-trust">
            <Icon name="lock" size={13} />
            {/* 文字包成一个 flex 项；“任何”“服务器”不拆开（spec §6.7 R15） */}
            <span>
              文件只在你的浏览器里解析，不会上传到<span className="nw">任何服务器</span>
            </span>
          </p>
        )}
      </div>
    </section>
  )
}
