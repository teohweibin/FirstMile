'use client'

import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'

// ============================================================================
// Types
// ============================================================================

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
  isLoading?: boolean
  toolCalls?: Array<{ id: string; name: string; args: Record<string, unknown>; result?: unknown }>
  suggestedFollowups?: string[]
}

export interface ChatSession {
  id: string
  title: string
  messages: ChatMessage[]
  createdAt: Date
  updatedAt: Date
}

interface AIContextValue {
  // Manager state
  isManagerOpen: boolean
  openManager: () => void
  closeManager: () => void
  toggleManager: () => void

  // Current chat
  chatHistory: ChatMessage[]
  addMessage: (msg: Omit<ChatMessage, 'id' | 'timestamp'>) => void
  clearHistory: () => void

  // Session history (past conversations)
  sessions: ChatSession[]
  currentSessionId: string | null
  isHistoryOpen: boolean
  toggleHistory: () => void
  startNewSession: () => void
  loadSession: (id: string) => void
  deleteSession: (id: string) => void

  // Typing indicator
  isTyping: boolean
  setIsTyping: (v: boolean) => void

  // Page context
  currentPageContext: string

  // Suggestions
  hasPendingSuggestions: boolean
}

// ============================================================================
// Context
// ============================================================================

const AIContext = createContext<AIContextValue | null>(null)

export function useAI(): AIContextValue {
  const ctx = useContext(AIContext)
  if (!ctx) {
    throw new Error('useAI must be used within an AIProvider')
  }
  return ctx
}

// ============================================================================
// localStorage persistence helpers
// ============================================================================

const STORAGE_KEY = 'autopilot_ai_chat_sessions'
const MAX_SESSIONS = 30

function loadSessionsFromStorage(): ChatSession[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as ChatSession[]
    return parsed.map(s => ({
      ...s,
      createdAt: new Date(s.createdAt),
      updatedAt: new Date(s.updatedAt),
      messages: s.messages.map(m => ({ ...m, timestamp: new Date(m.timestamp) })),
    }))
  } catch {
    return []
  }
}

function saveSessionsToStorage(sessions: ChatSession[]) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, MAX_SESSIONS)))
  } catch {
    // storage full or unavailable — fail silently, history is a nice-to-have
  }
}

function deriveTitle(messages: ChatMessage[]): string {
  const firstUser = messages.find(m => m.role === 'user')
  if (!firstUser) return 'New conversation'
  const text = firstUser.content.trim()
  return text.length > 48 ? text.slice(0, 46) + '…' : text
}

// ============================================================================
// Provider
// ============================================================================

export function AIProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [isManagerOpen, setIsManagerOpen] = useState(false)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null)
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([])
  const [isTyping, setIsTyping] = useState(false)
  const hydrated = useRef(false)

  // Hydrate from localStorage once on mount
  useEffect(() => {
    const stored = loadSessionsFromStorage()
    setSessions(stored)
    hydrated.current = true
  }, [])

  // Persist sessions to localStorage whenever they change (post-hydration)
  useEffect(() => {
    if (!hydrated.current) return
    saveSessionsToStorage(sessions)
  }, [sessions])

  const openManager = useCallback(() => setIsManagerOpen(true), [])
  const closeManager = useCallback(() => setIsManagerOpen(false), [])
  const toggleManager = useCallback(() => setIsManagerOpen(prev => !prev), [])
  const toggleHistory = useCallback(() => setIsHistoryOpen(prev => !prev), [])

  // Ref mirrors currentSessionId so addMessage can read/assign it without a nested setState.
  const sessionIdRef = useRef<string | null>(null)

  // Persist a message list into the sessions list under the given id (create-or-update).
  const persistCurrent = useCallback((messages: ChatMessage[], sessionId: string) => {
    const realMessages = messages.filter(m => !m.isLoading)
    if (realMessages.length === 0) return

    setSessions(prev => {
      const existingIdx = prev.findIndex(s => s.id === sessionId)
      const title = deriveTitle(realMessages)
      const now = new Date()

      if (existingIdx >= 0) {
        const updated = [...prev]
        updated[existingIdx] = { ...updated[existingIdx], messages: realMessages, title, updatedAt: now }
        const [session] = updated.splice(existingIdx, 1)
        return [session, ...updated]
      }
      return [{ id: sessionId, title, messages: realMessages, createdAt: now, updatedAt: now }, ...prev]
    })
  }, [])

  const addMessage = useCallback((msg: Omit<ChatMessage, 'id' | 'timestamp'>) => {
    setChatHistory(prev => {
      let next: ChatMessage[]
      if (msg.role === 'assistant' && !msg.isLoading) {
        const withoutLoading = prev.filter(m => !m.isLoading)
        next = [...withoutLoading, { ...msg, id: crypto.randomUUID(), timestamp: new Date() }]
      } else {
        next = [...prev, { ...msg, id: crypto.randomUUID(), timestamp: new Date() }]
      }

      // Persist once we have a real (non-loading) exchange
      if (!(msg.role === 'assistant' && msg.isLoading)) {
        if (!sessionIdRef.current) {
          sessionIdRef.current = crypto.randomUUID()
          setCurrentSessionId(sessionIdRef.current)
        }
        persistCurrent(next, sessionIdRef.current)
      }
      return next
    })
  }, [persistCurrent])

  const clearHistory = useCallback(() => {
    setChatHistory([])
    sessionIdRef.current = null
    setCurrentSessionId(null)
  }, [])

  const startNewSession = useCallback(() => {
    setChatHistory([])
    sessionIdRef.current = null
    setCurrentSessionId(null)
    setIsHistoryOpen(false)
  }, [])

  const loadSession = useCallback((id: string) => {
    setSessions(prev => {
      const found = prev.find(s => s.id === id)
      if (found) {
        setChatHistory(found.messages)
        sessionIdRef.current = id
        setCurrentSessionId(id)
      }
      return prev
    })
    setIsHistoryOpen(false)
  }, [])

  const deleteSession = useCallback((id: string) => {
    setSessions(prev => prev.filter(s => s.id !== id))
    if (sessionIdRef.current === id) {
      sessionIdRef.current = null
      setChatHistory([])
      setCurrentSessionId(null)
    }
  }, [])

  return (
    <AIContext.Provider
      value={{
        isManagerOpen,
        openManager,
        closeManager,
        toggleManager,
        chatHistory,
        addMessage,
        clearHistory,
        sessions,
        currentSessionId,
        isHistoryOpen,
        toggleHistory,
        startNewSession,
        loadSession,
        deleteSession,
        isTyping,
        setIsTyping,
        currentPageContext: pathname,
        hasPendingSuggestions: false,
      }}
    >
      {children}
    </AIContext.Provider>
  )
}
