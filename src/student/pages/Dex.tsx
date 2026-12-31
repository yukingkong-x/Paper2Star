import { useStudent } from '../store'
import { CATEGORIES, CATEGORY_ORDER } from '../../config/categories'
import { STAR_CARDS, cardCategory } from '../../content'

/** 与 3D 游戏共用同一份星卡数据，避免图鉴和星球里看到两套名字 */
export function Dex(): React.JSX.Element {
  const { enterGame } = useStudent()
  const groups = CATEGORY_ORDER.map((key) => ({
    key,
    meta: CATEGORIES[key],
    cards: STAR_CARDS.filter((c) => cardCategory(c) === key).slice(0, 3),
  }))

  return (
    <>
      <div className="st-page-head">
        <h1>知识图鉴</h1>
        <span className="st-page-sub">按四颗星球分类，星卡名称与 3D 星际世界完全一致</span>
      </div>
      {groups.map((g) => (
        <section className="st-dex-group" key={g.key}>
          <div className="st-section-title">
            {g.meta.icon} {g.meta.station} <small>{g.meta.label} · {g.cards.length} 张</small>
            <button className="st-btn ghost small" style={{ marginLeft: 'auto' }} onClick={() => enterGame(g.key)}>去预习</button>
          </div>
          <div className="st-dex-grid">
            {g.cards.map((c) => (
              <div className="st-dex-card" key={c.id}>
                <span className="st-dex-ico">{c.emoji}</span>{c.title}
              </div>
            ))}
            {g.cards.length < 3 && (
              <div className="st-dex-card miss">还有星卡等你去 3D 星球里找</div>
            )}
          </div>
        </section>
      ))}
      <p className="st-meta">图鉴展示的是示例数据；真正的收集、听故事与答题都在 3D 星际探索里完成。</p>
    </>
  )
}
