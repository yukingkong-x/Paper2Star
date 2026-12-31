import { StudentProvider, useStudent } from './store'
import type { StudentPage } from './data'
import { STUDENT_PROFILE } from './data'
import { Home } from './pages/Home'
import { MapPage } from './pages/MapPage'
import { Tasks } from './pages/Tasks'
import { Dex } from './pages/Dex'
import { Growth } from './pages/Growth'
import './student.css'

/** 方案 7.3 官方导航：星际首页、探索地图、我的任务、知识图鉴、成长中心 */
const NAV: { id: StudentPage; label: string; icon: string }[] = [
  { id: 'home', label: '星际首页', icon: '🏠' },
  { id: 'map', label: '探索地图', icon: '🪐' },
  { id: 'tasks', label: '我的任务', icon: '📋' },
  { id: 'dex', label: '知识图鉴', icon: '📖' },
  { id: 'growth', label: '成长中心', icon: '⭐' },
]

const PAGES: Record<StudentPage, () => React.JSX.Element> = {
  home: Home, map: MapPage, tasks: Tasks, dex: Dex, growth: Growth,
}

function Shell(): React.JSX.Element {
  const { page, setPage, stars, toast, sampleLabel } = useStudent()
  const Page = PAGES[page]
  return (
    <div className="st-root">
      <header className="st-top">
        <div className="st-brand">
          <div className="st-brand-mark">✦</div>
          <div>
            <div className="st-brand-name">Paper2Star</div>
            <span className="st-brand-sub">星际学习端</span>
          </div>
        </div>
        <div className="st-top-right">
          <span className="st-sample">{sampleLabel}</span>
          <span className="st-star-chip">⭐ {stars} 颗星星</span>
          <div className="st-profile">
            <div className="st-avatar">{STUDENT_PROFILE.avatar}</div>
            <div>
              <div className="st-profile-name">{STUDENT_PROFILE.name}</div>
              <div className="st-profile-role">{STUDENT_PROFILE.className}</div>
            </div>
          </div>
        </div>
      </header>
      <nav className="st-tabs" aria-label="学生端导航">
        {NAV.map((n) => (
          <button key={n.id} className={`st-tab ${page === n.id ? 'active' : ''}`} onClick={() => setPage(n.id)}>
            <span className="st-tab-ico">{n.icon}</span>{n.label}
          </button>
        ))}
      </nav>
      <main className="st-main"><Page /></main>
      {toast && <div className="st-toast">{toast}</div>}
    </div>
  )
}

export default function StudentApp(): React.JSX.Element {
  return <StudentProvider><Shell /></StudentProvider>
}
