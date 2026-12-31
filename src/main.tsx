import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import CreatePage from './create/CreatePage'
import TeacherApp from './teacher/TeacherApp'
import StudentApp from './student/StudentApp'

const root = createRoot(document.getElementById('root')!)

/**
 * 三个入口共用一个 index.html（静态托管无需 rewrite）：
 *   /                 → 模式二：孩子的 3D 星球世界
 *   /#/create         → 模式一：大人的摘星工坊创作页
 *   /#/teacher        → 教师端工作台（2.0 首轮 5 页可点击 UI 原型）
 *   /#/student        → 学生端 5 页功能框架（3D 星际游戏仍是独立的核心学习体验）
 *   ?create=1 / ?teacher=1 / ?student=1 → 同上，方便直接给链接 / 无头验证
 */
function isCreateRoute(): boolean {
  return location.hash.startsWith('#/create') || new URLSearchParams(location.search).has('create')
}
function isTeacherRoute(): boolean {
  return location.hash.startsWith('#/teacher') || new URLSearchParams(location.search).has('teacher')
}
function isStudentRoute(): boolean {
  return location.hash.startsWith('#/student') || new URLSearchParams(location.search).has('student')
}

function render(): void {
  const create = isCreateRoute()
  const teacher = isTeacherRoute()
  const student = isStudentRoute()
  // 游戏用 overflow:hidden + touch-action:none；创作页与教师端要能滚动和输入
  // 学生端滚动由 student.css 的 html:has(.st-root) 独立负责，不依赖 cr-body
  document.documentElement.classList.toggle('cr-body', create || teacher)
  document.body.classList.toggle('cr-body', create || teacher)
  // 非游戏页直接隐藏 boot 占位；游戏页保留它，由 App 在资源加载完成后注入 CSS 隐藏
  // （不要 remove：runtime_check 会读它的 computedStyle 判断加载是否结束）
  if (create || teacher || student) {
    const boot = document.getElementById('boot')
    if (boot) boot.style.display = 'none'
  }
  root.render(
    <React.StrictMode>
      {student ? <StudentApp /> : teacher ? <TeacherApp /> : create ? <CreatePage /> : <App />}
    </React.StrictMode>,
  )
}

window.addEventListener('hashchange', render)
render()
