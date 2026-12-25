import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'

export default function useAccessList(path) {
  const [people, setPeople] = useState(null)
  const [failed, setFailed] = useState(false)
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => {
    setPeople(null)
    setFailed(false)
    setRevision(n => n + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    api.get(path, { authenticated: true, signal }).then(({ data }) => {
      if (!signal.aborted) setPeople(data)
    }).catch(() => {
      if (!signal.aborted) setFailed(true)
    })
    return () => controller.abort()
  }, [path, revision])

  return { people, failed, reload }
}
