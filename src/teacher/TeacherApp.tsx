import type { ReactNode } from 'react'
import { TeacherProvider, useTeacher, type TeacherPage } from './store'
import { Overview } from './pages/Overview'
import { Planning } from './pages/Planning'
import { Library } from './pages/Library'
import { Review } from './pages/Review'
import { Analytics } from './pages/Analytics'
import './teacher.css'

const NAV: { id: TeacherPage; label: string; crumb: string; icon: ReactNode }[] = [
  { id: 'overview', label: '教学总览', crumb: '教师每日入口', icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" /></svg> },
  { id: 'planning', label: 'AI 智能备课', crumb: '创建课程和任务', icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9ZM18 2v7m-3.5-3.5h7" /></svg> },
  { id: 'library', label: '教材与知识库', crumb: '管理教材来源', icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 2h10l4 4v16H5zM14 2v5h5M9 12h6m-6 4h5" /></svg> },
  { id: 'review', label: '任务预览与发布', crumb: '', icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" /></svg> },
  { id: 'analytics', label: '学情分析', crumb: '查看学习反馈', icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18M7 15l4-5 3 3 5-7" /></svg> },
]

const PAGES: Record<TeacherPage, () => React.JSX.Element> = {
  overview: Overview,
  planning: Planning,
  library: Library,
  review: Review,
  analytics: Analytics,
}

function Shell(): React.JSX.Element {
  const { page, setPage, toast, sampleLabel } = useTeacher()
  const current = NAV.find((n) => n.id === page) ?? NAV[0]
  const Page = PAGES[page]
  return (
    <div className="tw-root">
      <div className="tw-shell">
        <aside className="tw-side">
          <div className="tw-brand">
            <div className="tw-brand-mark">P</div>
            <div>
              <div className="tw-brand-name">Paper2Star 2.0</div>
              <span className="tw-brand-sub">教师工作台</span>
            </div>
          </div>
          <div className="tw-brand-rule" />
          <div className="tw-nav-label">工作空间</div>
          <nav className="tw-nav">
            {NAV.map((n) => (
              <button key={n.id} className={page === n.id ? 'active' : ''} onClick={() => setPage(n.id)}>
                <span className="tw-nav-ico">{n.icon}</span>{n.label}
              </button>
            ))}
          </nav>
          <div className="tw-side-foot">
            <div><b>李老师</b> · 三年级（2）班</div>
            <div className="tw-foot-tag">演示原型 · V1.0</div>
          </div>
        </aside>

        <div className="tw-main">
          <header className="tw-top">
            <div className="tw-top-title">{current.label}{current.crumb && <span className="tw-top-crumb">{current.crumb}</span>}</div>
            <div className="tw-top-right">
              <span className="tw-sample">{sampleLabel}</span>
              <div className="tw-profile">
                <div className="tw-avatar">李</div>
                <div>
                  <div className="tw-profile-name">李老师</div>
                  <div className="tw-profile-role">小学科学教师</div>
                </div>
              </div>
            </div>
          </header>
          <main className="tw-body"><Page /></main>
        </div>
      </div>
      {toast && <div className="tw-toast" role="status">{toast}</div>}
    </div>
  )
}

export default function TeacherApp(): React.JSX.Element {
  return <TeacherProvider><Shell /></TeacherProvider>
}
