import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { favouriteId } from '../../services/localdb'
import type { SyncEngine } from '../../services/sync'
import type { FavouriteType } from '../../services/types'

/** Bookmark a word / grammar topic / lesson: saved locally at once, synced to the user's other devices. */
export async function setFavourite(engine: SyncEngine, itemType: FavouriteType, rawKey: string, on: boolean) {
  const itemKey = itemType === 'word' ? rawKey.trim().toLowerCase() : rawKey
  const id = favouriteId(itemType, itemKey)
  if (on) await engine.store.putFavourite({ id, itemType, itemKey, createdAt: new Date().toISOString(), changeSeq: 0 })
  else await engine.store.deleteFavourite(id)
  await engine.enqueue('favourite.set', { itemType, itemKey, on }, id)
}

export function useFavourites() {
  const { engine, dataVersion } = useAuth()
  const [items, setItems] = useState<{ itemType: FavouriteType; itemKey: string; createdAt: string }[]>([])
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!engine) return
    let live = true
    void engine.store.allFavourites().then((rows) => { if (live) setItems(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))) })
    return () => { live = false }
  }, [engine, dataVersion, tick])
  const has = (type: FavouriteType, key: string) => items.some((f) => f.itemType === type && f.itemKey === (type === 'word' ? key.toLowerCase() : key))
  return { items, has, refresh: () => setTick((t) => t + 1) }
}
