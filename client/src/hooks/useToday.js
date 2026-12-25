import { useState, useEffect } from 'react'
import { today } from '../pages/diary'

export default function useToday() {
  const [currentDay, setCurrentDay] = useState(today)
  useEffect(() => {
    const timer = setInterval(() => setCurrentDay(today()), 30000)
    return () => clearInterval(timer)
  }, [])
  return currentDay
}
