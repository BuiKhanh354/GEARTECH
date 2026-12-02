import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import apiClient from '../../api/client'
import { useAuthStore } from '../../store/authStore'

interface ProtectedRouteProps {
  allowedRoles?: string[]
  children?: ReactNode
}

/**
 * Bảo vệ route theo trạng thái đăng nhập và vai trò (role) được xác thực từ Backend.
 * Ngăn truy cập trái phép hoặc hiển thị giao diện đăng nhập giả khi chưa có phiên hợp lệ.
 */
export default function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const location = useLocation()
  const { token, user, setSession, logout } = useAuthStore()
  const storedToken = token || (typeof window !== 'undefined' ? localStorage.getItem('token') : null)

  const [status, setStatus] = useState<'checking' | 'authorized' | 'unauthenticated' | 'forbidden'>(
    storedToken ? 'checking' : 'unauthenticated'
  )
  const [verifiedRole, setVerifiedRole] = useState<string | null>(user?.role ?? null)

  const allowedRolesKey = allowedRoles?.join(',') ?? ''

  useEffect(() => {
    let cancelled = false

    const verifySession = async () => {
      if (!storedToken) {
        if (!cancelled) setStatus('unauthenticated')
        return
      }

      try {
        const res = await apiClient.get('/auth/profile')
        const fetchedUser = res.data?.user
        if (!fetchedUser) {
          logout()
          if (!cancelled) setStatus('unauthenticated')
          return
        }

        setSession(storedToken, fetchedUser)
        if (!cancelled) {
          setVerifiedRole(fetchedUser.role)
          const roles = allowedRolesKey ? allowedRolesKey.split(',') : null
          if (roles && !roles.includes(fetchedUser.role)) {
            setStatus('forbidden')
          } else {
            setStatus('authorized')
          }
        }
      } catch {
        logout()
        if (!cancelled) setStatus('unauthenticated')
      }
    }

    verifySession()
    return () => {
      cancelled = true
    }
  }, [storedToken, allowedRolesKey, setSession, logout])

  if (!storedToken || status === 'unauthenticated') {
    const redirectTarget = encodeURIComponent(`${location.pathname}${location.search}`)
    return <Navigate to={`/login?redirect=${redirectTarget}`} replace />
  }

  if (status === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <div className="text-center">
          <div className="w-10 h-10 border-[3px] border-[#ff4655] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
            Đang xác thực phiên đăng nhập...
          </p>
        </div>
      </div>
    )
  }

  if (status === 'forbidden') {
    const fallbackPath = verifiedRole === 'admin' ? '/admin' : verifiedRole === 'shop' ? '/shop' : '/profile'
    return <Navigate to={fallbackPath} replace />
  }

  return children ? <>{children}</> : <Outlet />
}
