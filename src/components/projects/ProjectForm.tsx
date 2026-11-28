'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { MAX_EXTRACT_BYTES, MAX_EXTRACT_FILES, type ReportExtraction } from '@/lib/projects/extract-report'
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
  const [overviewFile, setOverviewFile] = useState<File | null>(null)
  const [landFile, setLandFile] = useState<File | null>(null)
  const [extraNote, setExtraNote] = useState('')
  const [extracting, setExtracting] = useState(false)
  const [extractNotes, setExtractNotes] = useState<string[]>([])
  const [extractMissing, setExtractMissing] = useState<string[]>([])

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

  function applyExtraction(data: ReportExtraction) {
    if (data.name) setName(data.name)
    if (data.description) setDescription(data.description)
    if (data.project_type) setProjectType(data.project_type)
    if (data.sido) setSido(data.sido)
    if (data.sigungu) setSigungu(data.sigungu)
    if (data.land_types.length) setLandTypes(data.land_types)
    if (data.structures.length) setStructures(data.structures)
    if (data.start_date) setStartDate(data.start_date)
    if (data.end_date) setEndDate(data.end_date)
    setNumbers((cur) => {
      const next = { ...cur }
      for (const key of Object.keys(next) as NumKey[]) {
        const value = data[key]
        if (typeof value === 'number') next[key] = String(value)
      }
      return next
    })
    setExtractNotes(data.notes)
    setExtractMissing(data.missing)
  }

  function neededHint(label: string, fallback?: string) {
    if (extractMissing.includes(label)) return '문서에서 찾지 못했습니다. 이 칸에 입력해 주세요.'
    return fallback
  }

  function savedDescription(): string | null {
    const base = description.trim()
    const extra = extraNote.trim()
    if (!extra) return base || null
    if (base.includes(extra)) return base.slice(0, 2000)
    return `${base ? `${base}\n` : ''}${extra}`.slice(0, 2000)
  }

  async function onExtract() {
    setError(null)
    const chosen = [overviewFile, landFile].filter((file): file is File => file != null)
    if (!chosen.length && extraNote.trim().length < 8) {
      setError('사업개요와 편입용지조서를 올려 주세요. 문서에 없는 내용은 추가 정보에 적어 주세요.')
      return
    }
    if (chosen.length > MAX_EXTRACT_FILES) {
      setError('파일은 사업개요와 편입용지조서, 두 개까지입니다.')
      return
    }
    if (chosen.some((file) => file.size > MAX_EXTRACT_BYTES)) {
      setError('한 파일은 4MB 이하로 올려 주세요. 실시설계 전체가 아니라 사업개요와 편입용지조서만 올려 주세요.')
      return
    }

    setExtracting(true)
    try {
      const body = new FormData()
      for (const file of chosen) body.append('files', file)
      if (extraNote.trim()) body.append('note', extraNote.trim())
      const res = await fetch('/api/projects/extract', { method: 'POST', body })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(payload.error ?? '보고서에서 값을 읽지 못했습니다.')
        return
      }
      applyExtraction(payload as ReportExtraction)
    } catch {
      setError('보고서에서 값을 읽지 못했습니다. 네트워크를 확인해 주세요.')
    } finally {
      setExtracting(false)
    }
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
        body: JSON.stringify({ name: name.trim(), description: savedDescription(), conditions }),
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
      <section className="space-y-4 rounded-card border border-gray-200 bg-gray-50 p-4">
        <div className="space-y-2">
          <h2 className="text-base font-bold text-gray-900">사업개요와 편입용지조서를 올려 주세요</h2>
          <p className="text-sm text-gray-600">
            실시설계나 기본계획에서 그 두 부분만 올리면 칸을 채웁니다. 문서에 없는 군사·문화유산·개발제한구역은
            비워 둡니다.
          </p>
        </div>
        <FileSlot
          title="사업개요"
          detail="사업명, 위치, 기간, 사업비, 저수량·제방·연장 같은 규모가 적힌 부분을 올려 주세요."
          file={overviewFile}
          onChange={(file) => {
            setOverviewFile(file)
            setExtractNotes([])
            setExtractMissing([])
          }}
        />
        <FileSlot
          title="편입용지조서"
          detail="전·답·과수원·임야·하천 지목과 면적이 적힌 조서를 올려 주세요."
          file={landFile}
          onChange={(file) => {
            setLandFile(file)
            setExtractNotes([])
            setExtractMissing([])
          }}
        />
        <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
          <span>
            추가 정보 <span className="font-normal text-gray-500">문서에 없을 때만</span>
          </span>
          <textarea
            className="w-full min-h-20 px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-btn focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
            value={extraNote}
            onChange={(e) => setExtraNote(e.target.value)}
            maxLength={4000}
            placeholder="예: 굴착 깊이 12m, 군사시설 보호구역에 해당"
          />
          <span className="text-xs font-normal text-gray-500">
            사업개요와 편입용지조서에 없는 값이 있으면 여기에 적어 주세요. 없으면 비워 두고, 추출 뒤에 빈칸만 입력해도 됩니다.
          </span>
        </label>
        <Button type="button" variant="secondary" loading={extracting} onClick={() => void onExtract()}>
          추출해서 넣기
        </Button>
        {extractNotes.length > 0 && (
          <ul className="text-sm text-gray-600 list-disc pl-5">
            {extractNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
        {extractMissing.length > 0 && (
          <p className="text-sm text-gray-800">
            문서에서 못 찾은 항목이 있습니다. 표시된 칸에 입력해 주세요: {extractMissing.join(', ')}
          </p>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-base font-bold text-gray-900">사업</h2>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
          <span>
            사업명 <span className="text-status-error">*</span>
          </span>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
          {neededHint('사업명') && <span className="text-xs font-normal text-primary-700">{neededHint('사업명')}</span>}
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
            <span>
              시·군·구 <span className="text-status-error">*</span>
            </span>
            <input className={inputClass} value={sigungu} onChange={(e) => setSigungu(e.target.value)} required maxLength={40} />
            {neededHint('시·군·구') && (
              <span className="text-xs font-normal text-primary-700">{neededHint('시·군·구')}</span>
            )}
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
          <NumField label={FIELD_LABEL.forest_area_ha} hint={neededHint(FIELD_LABEL.forest_area_ha)} value={numbers.forest_area_ha} onChange={(v) => setNumbers({ ...numbers, forest_area_ha: v })} />
        )}
        {landTypes.includes('farmland') && (
          <NumField label={FIELD_LABEL.farmland_area_ha} hint={neededHint(FIELD_LABEL.farmland_area_ha)} value={numbers.farmland_area_ha} onChange={(v) => setNumbers({ ...numbers, farmland_area_ha: v })} />
        )}
        {landTypes.includes('river') && (
          <NumField label={FIELD_LABEL.river_distance_m} hint={neededHint(FIELD_LABEL.river_distance_m)} value={numbers.river_distance_m} onChange={(v) => setNumbers({ ...numbers, river_distance_m: v })} />
        )}
      </fieldset>

      <section className="space-y-4">
        <h2 className="text-base font-bold text-gray-900">규모</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumField label="부지면적(㎡)" required hint={neededHint('부지면적(㎡)')} value={numbers.site_area_m2} onChange={(v) => setNumbers({ ...numbers, site_area_m2: v })} />
          <NumField label="사업비(억원)" required hint={neededHint('사업비(억원)')} value={numbers.budget_eok} onChange={(v) => setNumbers({ ...numbers, budget_eok: v })} />
          <NumField label={FIELD_LABEL.excavation_depth_m} hint={neededHint(FIELD_LABEL.excavation_depth_m, '10m 이상이면 지하안전 검토 대상일 수 있습니다.')} value={numbers.excavation_depth_m} onChange={(v) => setNumbers({ ...numbers, excavation_depth_m: v })} />
          <NumField label={FIELD_LABEL.road_length_m} hint={neededHint(FIELD_LABEL.road_length_m, '도로가 없으면 비워 두세요.')} value={numbers.road_length_m} onChange={(v) => setNumbers({ ...numbers, road_length_m: v })} />
          <NumField label={FIELD_LABEL.road_width_m} hint={neededHint(FIELD_LABEL.road_width_m)} value={numbers.road_width_m} onChange={(v) => setNumbers({ ...numbers, road_width_m: v })} />
        </div>
        {extras.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {extras.map((key) => (
              <NumField key={key} label={FIELD_LABEL[key]} hint={neededHint(FIELD_LABEL[key])} value={numbers[key]} onChange={(v) => setNumbers({ ...numbers, [key]: v })} />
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
          {neededHint('착수예정일') && (
            <span className="text-xs font-normal text-primary-700">{neededHint('착수예정일')}</span>
          )}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
          준공목표일
          <input type="date" className={inputClass} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          {neededHint('준공목표일') && (
            <span className="text-xs font-normal text-primary-700">{neededHint('준공목표일')}</span>
          )}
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

function FileSlot({
  title,
  detail,
  file,
  onChange,
}: {
  title: string
  detail: string
  file: File | null
  onChange: (file: File | null) => void
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium border border-gray-200 rounded-btn cursor-pointer bg-white hover:bg-gray-50">
          <Upload size={14} />
          {title}
          <input
            type="file"
            accept=".pdf,.hwpx,.docx,.doc,.xlsx,.xls,application/pdf"
            hidden
            onChange={(e) => {
              onChange(e.target.files?.[0] ?? null)
              e.target.value = ''
            }}
          />
        </label>
        <span className="text-sm text-gray-700">{file ? file.name : '선택된 파일 없음'}</span>
      </div>
      <p className="text-xs text-gray-500">{detail}</p>
    </div>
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
      {hint && (
        <span className={`text-xs font-normal ${hint.startsWith('문서에서') ? 'text-primary-700' : 'text-gray-500'}`}>
          {hint}
        </span>
      )}
    </label>
  )
}
