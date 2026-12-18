import type { ReactNode } from 'react'

interface CardProps {
  id?: string
  title: string
  subtitle?: string
  className?: string
  children: ReactNode
}

export function Card({ id, title, subtitle, className = '', children }: CardProps) {
  return (
    <section className={`card ${className}`} id={id} aria-labelledby={id ? `${id}-title` : undefined}>
      <header className="card__head">
        <h2 className="card__title" id={id ? `${id}-title` : undefined}>
          {title}
        </h2>
        {subtitle && <span className="card__subtitle">{subtitle}</span>}
      </header>
      {children}
    </section>
  )
}
