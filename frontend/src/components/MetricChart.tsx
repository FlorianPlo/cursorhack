import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  type ChartOptions,
  type ChartType,
  type Plugin,
  type TooltipItem,
} from 'chart.js'
import { Bar, Line } from 'react-chartjs-2'
import { theme } from '../theme'
import type { HrSample } from '../types'

interface RefLineOptions {
  value?: number
  label?: string
}

declare module 'chart.js' {
  interface PluginOptionsByType<TType extends ChartType> {
    refLine?: RefLineOptions
  }
}

const refLinePlugin: Plugin = {
  id: 'refLine',
  afterDatasetsDraw(chart, _args, opts: RefLineOptions) {
    if (opts?.value == null) return
    const y = chart.scales.y.getPixelForValue(opts.value)
    const { left, right } = chart.chartArea
    const { ctx } = chart
    ctx.save()
    ctx.setLineDash([5, 4])
    ctx.strokeStyle = theme.muted
    ctx.lineWidth = 1.25
    ctx.beginPath()
    ctx.moveTo(left, y)
    ctx.lineTo(right, y)
    ctx.stroke()
    if (opts.label) {
      ctx.setLineDash([])
      ctx.fillStyle = theme.muted
      ctx.font = '500 11px Inter, system-ui, sans-serif'
      ctx.textAlign = 'right'
      ctx.textBaseline = 'bottom'
      ctx.fillText(opts.label, right - 2, y - 3)
    }
    ctx.restore()
  },
}

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, LineElement, Tooltip, Filler, refLinePlugin)
ChartJS.defaults.font.family = 'Inter, system-ui, sans-serif'
ChartJS.defaults.color = theme.muted

const tooltip = {
  backgroundColor: '#0E1116',
  borderColor: theme.border,
  borderWidth: 1,
  titleColor: theme.text,
  bodyColor: theme.text,
  padding: 10,
  cornerRadius: 10,
  displayColors: false,
  titleFont: { weight: 600 as const },
}

const xScale = {
  grid: { display: false },
  border: { color: theme.border },
  ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8, font: { size: 11 } },
}

const yScale = {
  grid: { color: theme.border },
  border: { display: false },
  ticks: { maxTicksLimit: 4, font: { size: 11 } },
}

const common = {
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 400 },
  interaction: { mode: 'index' as const, intersect: false },
}

const tooltipLabel =
  <T extends 'bar' | 'line'>(label: string, unit: string, digits: number) =>
  (ctx: TooltipItem<T>) =>
    `${label}: ${Number((ctx.parsed as { y: number }).y).toFixed(digits)}${unit ? ` ${unit}` : ''}`

interface MetricChartProps {
  kind: 'bar' | 'line'
  labels: string[]
  values: number[]
  /** Name shown in the tooltip, e.g. "Sleep". */
  label: string
  unit?: string
  digits?: number
  /** Per-bar colours (bar charts only). */
  colors?: string[]
  refLine?: { value: number; label?: string }
  beginAtZero?: boolean
  ariaLabel: string
}

export function MetricChart({
  kind,
  labels,
  values,
  label,
  unit = '',
  digits = 0,
  colors,
  refLine,
  beginAtZero = kind === 'bar',
  ariaLabel,
}: MetricChartProps) {
  const top = Math.max(...values, refLine?.value ?? -Infinity)

  if (kind === 'bar') {
    const options: ChartOptions<'bar'> = {
      ...common,
      plugins: {
        legend: { display: false },
        tooltip: { ...tooltip, callbacks: { label: tooltipLabel<'bar'>(label, unit, digits) } },
        refLine,
      },
      scales: { x: xScale, y: { ...yScale, beginAtZero, suggestedMax: top * 1.1 } },
    }
    return (
      <div className="chart" role="img" aria-label={ariaLabel}>
        <Bar
          options={options}
          data={{
            labels,
            datasets: [
              {
                label,
                data: values,
                backgroundColor: colors ?? theme.lime,
                hoverBackgroundColor: colors ?? theme.lime,
                borderRadius: 6,
                maxBarThickness: 28,
              },
            ],
          }}
        />
      </div>
    )
  }

  const options: ChartOptions<'line'> = {
    ...common,
    plugins: {
      legend: { display: false },
      tooltip: { ...tooltip, callbacks: { label: tooltipLabel<'line'>(label, unit, digits) } },
      refLine,
    },
    scales: { x: xScale, y: { ...yScale, beginAtZero, grace: '10%' } },
  }
  return (
    <div className="chart" role="img" aria-label={ariaLabel}>
      <Line
        options={options}
        data={{
          labels,
          datasets: [
            {
              label,
              data: values,
              borderColor: theme.lime,
              backgroundColor: theme.limeSoft,
              fill: true,
              tension: 0.35,
              borderWidth: 2.5,
              pointRadius: 3,
              pointHoverRadius: 6,
              pointBackgroundColor: theme.lime,
              pointBorderColor: theme.card,
              pointBorderWidth: 2,
            },
          ],
        }}
      />
    </div>
  )
}

export function HeartRateTrace({ samples, ariaLabel }: { samples: HrSample[]; ariaLabel: string }) {
  const options: ChartOptions<'line'> = {
    ...common,
    plugins: {
      legend: { display: false },
      tooltip: {
        ...tooltip,
        callbacks: {
          title: (items) => `${items[0]?.parsed.x ?? 0} s`,
          label: (ctx) => `Heart rate: ${ctx.parsed.y} bpm`,
        },
      },
    },
    scales: {
      x: {
        ...xScale,
        type: 'linear',
        min: samples[0]?.[0],
        max: samples[samples.length - 1]?.[0],
        ticks: { ...xScale.ticks, maxTicksLimit: 6, callback: (v) => `${v} s` },
      },
      y: { ...yScale, grace: '8%' },
    },
  }

  return (
    <div className="chart" role="img" aria-label={ariaLabel}>
      <Line
        options={options}
        data={{
          datasets: [
            {
              label: 'Heart rate',
              data: samples.map(([x, y]) => ({ x, y })),
              borderColor: theme.lime,
              backgroundColor: theme.limeSoft,
              fill: true,
              tension: 0.3,
              borderWidth: 2.5,
              pointRadius: 0,
              pointHoverRadius: 5,
              pointBackgroundColor: theme.lime,
            },
          ],
        }}
      />
    </div>
  )
}
