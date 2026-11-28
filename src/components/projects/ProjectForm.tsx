'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import {
  FIELD_LABEL,
  LAND_LABEL,
  LAND_TYPES,
  PROJECT_TYPES,
  SIDO,
  STRUCTURE_LABEL,
  STRUCTURES,
  type LandType,
  type ProjectConditions,
  type ProjectType,
  type StructureKind,
} from '@/lib/projects/conditions'

type NumKey =
  | 'forest_area_ha'
  | 'farmland_area_ha'
  | 'river_distance_m'
  | 'site_area_m2'
  | 'budget_eok'
  | 'excavation_depth_m'
  | 'road_length_m'
  | 'road_width_m'
  | 'pump_capacity_m3_day'
  | 'reservoir_capacity_m3'
  | 'embankment_height_m'
  | 'canal_length_m'

const inputClass =
  'w-full h-10 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-btn hover:border-gray-300 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary'

function blankNumbers(): Record<NumKey, string> {
  return {
    forest_area_ha: '',
    farmland_area_ha: '',
    river_distance_m: '',
    site_area_m2: '',
    budget_eok: '',
    excavation_depth_m: '',
    road_length_m: '',
    road_width_m: '',
    pump_capacity_m3_day: '',
    reservoir_capacity_m3: '',
    embankment_height_m: '',
    canal_length_m: '',
  }
}

function fromConditions(conditions: ProjectConditions): Record<NumKey, string> {
  const next = blankNumbers()
  for (const key of Object.keys(next) as NumKey[]) {
    const value = conditions[key]
    if (typeof value === 'number') next[key] = String(value)
  }
  return next
}

interface Props {
  mode: 'create' | 'edit'
  projectId?: string
  initialName?: string
  initialDescription?: string
  initialConditions?: ProjectConditions
}

export function ProjectForm({
  mode,
  projectId,
  initialName = '',
  initialDescription = '',
  initialConditions,
}: Props) {
  const router = useRouter()
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState(initialDescription)
  const [projectType, setProjectType] = useState<ProjectType>(initialConditions?.project_type ?? '저수지 신설')
  const [sido, setSido] = useState(initialConditions?.sido ?? '전라남도')
  const [sigungu, setSigungu] = useState(initialConditions?.sigungu ?? '')
  const [landTypes, setLandTypes] = useState<LandType[]>(initialConditions?.land_types ?? [])
  const [structures, setStructures] = useState<StructureKind[]>(initialConditions?.structures ?? [])
  const [numbers, setNumbers] = useState<Record<NumKey, string>>(
    initialConditions ? fromConditions(initialConditions) : blankNumbers()
  )
  const [startDate, setStartDate] = useState(initialConditions?.start_date ?? '')
  const [endDate, setEndDate] = useState(initialConditions?.end_date ?? '')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const extras = useMemo(() => {
    if (projectType === '저수지 신설' || projectType === '저수지 보수·둑높임') {
      return ['reservoir_capacity_m3', 'embankment_height_m'] as NumKey[]
    }
    if (projectType === '양배수장') return ['pump_capacity_m3_day'] as NumKey[]
    if (projectType === '용수로 정비' || projectType === '배수개선') return ['canal_length_m'] as NumKey[]
    if (projectType === '기타') {
      return ['reservoir_capacity_m3', 'embankment_height_m', 'pump_capacity_m3_day', 'canal_length_m'] as NumKey[]
    }
    return [] as NumKey[]
  }, [projectType])

  function toggleLand(key: LandType) {
    setLandTypes((cur) => (cur.includes(key) ? cur.filter((item) => item !== key) : [...cur, key]))
  }

  function toggleStructure(key: StructureKind) {
    setStructures((cur) => (cur.includes(key) ? cur.filter((item) => item !== key) : [...cur, key]))
  }

  function num(key: NumKey): number | null {
    const raw = numbers[key].trim()
    if (!raw) return null
    const value = Number(raw)
    return Number.isFinite(value) ? value : null
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    const site = num('site_area_m2')
    const budget = num('budget_eok')
    if (!name.trim() || !sigungu.trim() || site == null || site <= 0 || budget == null) {
      setError('사업명, 시·군·구, 부지면적, 사업비는 필수입니다.')
      return
    }
    if (landTypes.includes('forest') && num('forest_area_ha') == null) {
      setError('산지를 편입하면 산지 면적(ha)을 입력해 주세요.')
      return
    }
    if (landTypes.includes('farmland') && num('farmland_area_ha') == null) {
      setError('농지를 편입하면 농지 면적(ha)을 입력해 주세요.')
      return
    }

    const conditions: ProjectConditions = {
      project_type: projectType,
      sido,
      sigungu: sigungu.trim(),
      land_types: landTypes,
      structures,
      forest_area_ha: num('forest_area_ha'),
      farmland_area_ha: num('farmland_area_ha'),
      river_distance_m: num('river_distance_m'),
      site_area_m2: site,
      budget_eok: budget,
      excavation_depth_m: num('excavation_depth_m'),
      road_length_m: num('road_length_m'),
      road_width_m: num('road_width_m'),
      pump_capacity_m3_day: num('pump_capacity_m3_day'),
      reservoir_capacity_m3: num('reservoir_capacity_m3'),
      embankment_height_m: num('embankment_height_m'),
      canal_length_m: num('canal_length_m'),
      start_date: startDate || null,
      end_date: endDate || null,
    }

    setLoading(true)
    try {
      const res = await fetch(mode === 'create' ? '/api/projects' : `/api/projects/${projectId}`, {
        method: mode === 'create' ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), description: description.trim() || null, conditions }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(body.error ?? '저장하지 못했습니다.')
        return
      }
      router.push(`/projects/${body.id ?? projectId}`)
      router.refresh()
    } catch {
      setError('저장하지 못했습니다. 네트워크를 확인해 주세요.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-8">
      <section className="space-y-4">
        <h2 className="text-base font-bold text-gray-900">사업</h2>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
          사업명 <span className="text-status-error">*</span>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
          사업 유형 <span className="text-status-error">*</span>
          <select className={inputClass} value={projectType} onChange={(e) => setProjectType(e.target.value as ProjectType)}>
            {PROJECT_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
            시·도 <span className="text-status-error">*</span>
            <select className={inputClass} value={sido} onChange={(e) => setSido(e.target.value)}>
              {SIDO.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
            시·군·구 <span className="text-status-error">*</span>
            <input className={inputClass} value={sigungu} onChange={(e) => setSigungu(e.target.value)} required maxLength={40} />
          </label>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
          설명
          <textarea
            className="w-full min-h-20 px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-btn focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
          />
        </label>
      </section>

      <fieldset className="space-y-3">
        <legend className="text-base font-bold text-gray-900">부지 특성</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {LAND_TYPES.map((key) => (
            <label key={key} className="flex items-center gap-2 text-sm text-gray-800">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary-600"
                checked={landTypes.includes(key)}
                onChange={() => toggleLand(key)}
              />
              {LAND_LABEL[key]}
            </label>
          ))}
        </div>
        {landTypes.includes('forest') && (
          <NumField label={FIELD_LABEL.forest_area_ha} value={numbers.forest_area_ha} onChange={(v) => setNumbers({ ...numbers, forest_area_ha: v })} />
        )}
        {landTypes.includes('farmland') && (
          <NumField label={FIELD_LABEL.farmland_area_ha} value={numbers.farmland_area_ha} onChange={(v) => setNumbers({ ...numbers, farmland_area_ha: v })} />
        )}
        {landTypes.includes('river') && (
          <NumField label={FIELD_LABEL.river_distance_m} value={numbers.river_distance_m} onChange={(v) => setNumbers({ ...numbers, river_distance_m: v })} />
        )}
      </fieldset>

      <section className="space-y-4">
        <h2 className="text-base font-bold text-gray-900">규모</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumField label="부지면적(㎡)" required value={numbers.site_area_m2} onChange={(v) => setNumbers({ ...numbers, site_area_m2: v })} />
          <NumField label="사업비(억원)" required value={numbers.budget_eok} onChange={(v) => setNumbers({ ...numbers, budget_eok: v })} />
          <NumField label={FIELD_LABEL.excavation_depth_m} hint="10m 이상이면 지하안전 검토 대상일 수 있습니다." value={numbers.excavation_depth_m} onChange={(v) => setNumbers({ ...numbers, excavation_depth_m: v })} />
          <NumField label={FIELD_LABEL.road_length_m} hint="도로가 없으면 비워 두세요." value={numbers.road_length_m} onChange={(v) => setNumbers({ ...numbers, road_length_m: v })} />
          <NumField label={FIELD_LABEL.road_width_m} value={numbers.road_width_m} onChange={(v) => setNumbers({ ...numbers, road_width_m: v })} />
        </div>
        {extras.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {extras.map((key) => (
              <NumField key={key} label={FIELD_LABEL[key]} value={numbers[key]} onChange={(v) => setNumbers({ ...numbers, [key]: v })} />
            ))}
          </div>
        )}
      </section>

      <fieldset className="space-y-3">
        <legend className="text-base font-bold text-gray-900">구조물</legend>
        <div className="flex flex-wrap gap-3">
          {STRUCTURES.map((key) => (
            <label key={key} className="flex items-center gap-2 text-sm text-gray-800">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary-600"
                checked={structures.includes(key)}
                onChange={() => toggleStructure(key)}
              />
              {STRUCTURE_LABEL[key]}
            </label>
          ))}
        </div>
      </fieldset>

      <section className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
          착수예정일
          <input type="date" className={inputClass} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
          준공목표일
          <input type="date" className={inputClass} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </label>
      </section>

      {error && (
        <p role="alert" className="text-sm text-status-error">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" loading={loading}>
          {mode === 'create' ? '사업 등록하고 체크리스트 만들기' : '조건을 저장하고 다시 판정'}
        </Button>
        <Button type="button" variant="secondary" onClick={() => router.back()}>
          취소
        </Button>
      </div>
    </form>
  )
}

function NumField({
  label,
  value,
  onChange,
  required,
  hint,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  required?: boolean
  hint?: string
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
      <span>
        {label}
        {required && <span className="text-status-error"> *</span>}
      </span>
      <input
        inputMode="decimal"
        className={inputClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && <span className="text-xs font-normal text-gray-500">{hint}</span>}
    </label>
  )
}
