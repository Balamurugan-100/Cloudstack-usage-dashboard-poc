import DomainUsage from './pages/DomainUsage'

export default function App() {
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 font-sans">
      <header className="border-b border-gray-200 bg-white px-4 py-4">
        <div className="max-w-7xl mx-auto">
          <h1 className="text-lg font-semibold">CloudStack Usage PoC</h1>
          <p className="text-sm text-gray-500">Domain and VM resource usage</p>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 py-6">
        <DomainUsage />
      </main>
    </div>
  )
}
