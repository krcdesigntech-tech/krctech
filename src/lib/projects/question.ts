import type { ProjectConditions } from './conditions'

/** 체크리스트 항목에서 AI 질문으로 넘길 때 사업 조건을 함께 적는다. */
export function questionFor(input: {
  projectName: string
  conditions: ProjectConditions
  topicTitle: string
  rationale: string | null
}): string {
  const lines = [
    `사업명: ${input.projectName}`,
    `사업 유형: ${input.conditions.project_type}`,
    `위치: ${input.conditions.sido} ${input.conditions.sigungu}`,
    `부지면적: ${input.conditions.site_area_m2}㎡`,
    input.rationale ? `규칙이 든 이유: ${input.rationale}` : '',
    `질문: 「${input.topicTitle}」이 이 사업에서 왜 대상인지, 예외나 제출할 서류가 있는지를 근거와 함께 알려 주세요.`,
  ]
  return lines.filter(Boolean).join('\n').slice(0, 1800)
}
