import { useContext, type CSSProperties, type HTMLAttributes, type LiHTMLAttributes, type ReactNode } from 'react'
import { num } from '../format'
import { HoverReplayContext, useHoverProgress, useHoverReplay } from '../useHoverReplay'

type HoverPlayProps = {
  children: ReactNode
  as?: 'div' | 'li'
} & HTMLAttributes<HTMLElement> &
  LiHTMLAttributes<HTMLLIElement>

export function HoverPlay({ children, as: Tag = 'div', ...props }: HoverPlayProps) {
  const { progress, bind } = useHoverReplay()
  return (
    <HoverReplayContext.Provider value={progress}>
      <Tag {...props} {...bind}>
        {children}
      </Tag>
    </HoverReplayContext.Provider>
  )
}

export function LiveNumber({
  value,
  digits = 0,
  className,
}: {
  value: number
  digits?: number
  className?: string
}) {
  const inherited = useContext(HoverReplayContext)
  const local = useHoverReplay()
  const grouped = inherited != null
  const progress = grouped ? inherited : local.progress
  const shown = progress >= 1 ? value : value * progress
  return (
    <span className={className} {...(grouped ? undefined : local.bind)}>
      {num(shown, digits)}
    </span>
  )
}

export function LiveFill({
  value,
  className,
  style,
}: {
  value: number
  className?: string
  style?: CSSProperties
}) {
  const progress = useHoverProgress()
  const pct = Math.max(0, Math.min(100, value)) * progress
  return (
    <span
      className={className}
      style={{
        ...style,
        width: `${pct}%`,
        transition: progress < 1 ? 'none' : style?.transition,
      }}
    />
  )
}
