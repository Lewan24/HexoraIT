import { useEffect, useState } from 'react'
import { assetsApi } from '../api/resources'
import type { AssetLocation } from '../api/types'

export function useLocations(org?: string) {
  const [data, setData] = useState<{ org: string; places?: AssetLocation[] }>()
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!org) return
    let active = true
    assetsApi.locations(org).then(places => { if (active) setData({ org, places }) })
      .catch(() => { if (active) setData({ org }) })
    return () => { active = false }
  }, [org, version])
  return {
    places: data?.org === org ? data?.places : undefined,
    failed: !!data && data.org === org && !data.places,
    refresh: () => setVersion(v => v + 1),
  }
}
