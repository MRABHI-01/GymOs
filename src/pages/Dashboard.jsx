import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { BarChart, Bar, XAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { supabase } from '../lib/supabase'
import ProgressBar from '../components/ProgressBar'
import { GOALS } from '../lib/goals'
import { startOfDay, addDays, toDateKey, isSameDay, startOfMonth, addMonths } from '../lib/dates'

const MOOD_EMOJI = { 1: '😫', 2: '😕', 3: '😐', 4: '🙂', 5: '😄' }
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

// A clickable card. Whatever you put between <Card> and </Card> arrives as "children".
function Card({ to, title, children }) {
  return (
    <Link
      to={to}
      className="block bg-gray-900 border border-gray-800 rounded-xl p-4 hover:border-emerald-500/50 transition-colors"
    >
      <h3 className="text-sm uppercase tracking-wide text-gray-400 mb-3">{title}</h3>
      {children}
    </Link>
  )
}

function Dashboard() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    async function load() {
      const today = startOfDay(new Date())
      const todayKey = toDateKey(today)
      const weekStart = addDays(today, -6)
      const monthStart = startOfMonth(today)

      // Ask for everything AT THE SAME TIME instead of one after another
      const [userRes, workoutsRes, mealsRes, suppsRes, logsRes, dailyRes, expensesRes] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from('workouts').select('sets, reps, weight, created_at').gte('created_at', weekStart.toISOString()),
        supabase
          .from('meals')
          .select('calories, protein')
          .gte('eaten_at', today.toISOString())
          .lt('eaten_at', addDays(today, 1).toISOString()),
        supabase.from('supplements').select('id'),
        supabase.from('supplement_logs').select('supplement_id').eq('taken_on', todayKey),
        supabase.from('daily_logs').select('*').eq('day', todayKey).maybeSingle(),
        supabase
          .from('expenses')
          .select('amount')
          .gte('spent_on', toDateKey(monthStart))
          .lt('spent_on', toDateKey(addMonths(monthStart, 1))),
      ])

      const failed = [workoutsRes, mealsRes, suppsRes, logsRes, dailyRes, expensesRes].find((r) => r.error)
      if (failed) setError(failed.error.message)

      setData({
        name: userRes.data.user?.email?.split('@')[0] ?? '',
        workouts: workoutsRes.data ?? [],
        meals: mealsRes.data ?? [],
        supplementCount: suppsRes.data?.length ?? 0,
        takenCount: logsRes.data?.length ?? 0,
        daily: dailyRes.data, // may be null if nothing logged today
        expenses: expensesRes.data ?? [],
      })
    }
    load()
  }, [])

  if (!data) return <p className="text-gray-500">Loading your dashboard...</p>

  const { name, workouts, meals, supplementCount, takenCount, daily, expenses } = data

  // ---- Workout chart: one bar per day for the last 7 days ----
  const today = startOfDay(new Date())
  const chartData = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i - 6)
    const dayWorkouts = workouts.filter((w) => isSameDay(new Date(w.created_at), day))
    return {
      day: day.toLocaleDateString('en-IN', { weekday: 'short' }),
      volume: dayWorkouts.reduce((sum, w) => sum + w.sets * w.reps * Number(w.weight), 0),
      count: dayWorkouts.length,
    }
  })
  const activeDays = chartData.filter((d) => d.count > 0).length
  const weekVolume = chartData.reduce((sum, d) => sum + d.volume, 0)
  const todayExercises = chartData[6].count

  // ---- Other modules ----
  const calories = meals.reduce((sum, m) => sum + Number(m.calories), 0)
  const protein = meals.reduce((sum, m) => sum + Number(m.protein), 0)
  const spent = expenses.reduce((sum, x) => sum + Number(x.amount), 0)

  return (
    <div className="max-w-4xl">
      <h2 className="text-2xl font-bold">
        {greeting()}{name && `, ${name}`} 👋
      </h2>
      <p className="text-gray-400 mb-6">Here's your day at a glance.</p>

      {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

      {/* Training chart */}
      <Link
        to="/workout"
        className="block bg-gray-900 border border-gray-800 rounded-xl p-4 mb-4 hover:border-emerald-500/50 transition-colors"
      >
        <div className="flex flex-wrap items-end justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm uppercase tracking-wide text-gray-400">🏋️ Training · last 7 days</h3>
            <p className="text-2xl font-bold mt-1">{weekVolume.toLocaleString()} kg</p>
          </div>
          <div className="text-right text-sm text-gray-400">
            <p>{activeDays} / 7 active days</p>
            <p>{todayExercises} exercises today</p>
          </div>
        </div>
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <XAxis dataKey="day" stroke="#6b7280" fontSize={12} tickLine={false} axisLine={false} />
              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                contentStyle={{ background: '#111827', border: '1px solid #1f2937', borderRadius: 8 }}
                labelStyle={{ color: '#9ca3af' }}
                formatter={(value) => [`${value.toLocaleString()} kg`, 'Volume']}
              />
              <Bar dataKey="volume" fill="#10b981" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Link>

      {/* Module cards */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card to="/nutrition" title="🍗 Nutrition today">
          <div className="space-y-3">
            <ProgressBar label="Calories" value={calories} target={GOALS.calories} unit="kcal" />
            <ProgressBar label="Protein" value={protein} target={GOALS.protein} unit="g" />
          </div>
        </Card>

        <Card to="/supplements" title="💊 Supplements today">
          {supplementCount === 0 ? (
            <p className="text-gray-500 text-sm">No supplements set up yet. Tap to add.</p>
          ) : (
            <>
              <p className="text-2xl font-bold mb-3">
                {takenCount} / {supplementCount}{' '}
                <span className="text-base font-normal text-gray-400">taken</span>
              </p>
              <ProgressBar label="Progress" value={takenCount} target={supplementCount} unit="" />
            </>
          )}
        </Card>

        <Card to="/daily" title="📅 Daily">
          {!daily ? (
            <p className="text-gray-500 text-sm">Nothing logged today. Tap to log water, sleep and mood.</p>
          ) : (
            <div className="space-y-3">
              <ProgressBar label="💧 Water" value={daily.water_ml ?? 0} target={GOALS.water_ml} unit="ml" />
              <ProgressBar label="👟 Steps" value={daily.steps ?? 0} target={GOALS.steps} unit="" />
              <p className="text-sm text-gray-400">
                😴 {daily.sleep_hours ?? '–'} h sleep
                {daily.weight_kg && ` · ⚖️ ${daily.weight_kg} kg`}
                {daily.mood && ` · Mood ${MOOD_EMOJI[daily.mood]}`}
              </p>
            </div>
          )}
        </Card>

        <Card to="/expenses" title="💰 Spending this month">
          <p className="text-2xl font-bold mb-3">{inr.format(spent)}</p>
          <ProgressBar label="Budget" value={spent} target={GOALS.monthly_budget} unit="₹" />
        </Card>
      </div>
    </div>
  )
}

export default Dashboard