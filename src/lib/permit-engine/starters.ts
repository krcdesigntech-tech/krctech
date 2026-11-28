import type { Condition } from './condition-language'
import type { Trigger } from './evaluate'

/**
 * 주제 제목에 붙이는 초안. 저장해도 active=false 라서 확인 전에는 판정에 쓰이지 않는다.
 * 임계값은 upgrade_plan 부록 B의 초안이며, 관리자가 법령을 보고 확인한다.
 */
export interface StarterRule {
  rule_key: string
  titleIncludes: string
  triggers: Trigger
  rationale: string
  condition: Condition
}

export const STARTER_RULES: StarterRule[] = [
  {
    rule_key: 'forest_conversion_required',
    titleIncludes: '산지전용',
    triggers: 'mandatory',
    rationale: '산지를 편입하면 산지전용 협의 대상인지 확인이 필요합니다. 근거 초안은 산지관리법 제14조입니다.',
    condition: {
      all: [
        { field: 'land_types', op: 'contains', value: 'forest' },
        { field: 'forest_area_ha', op: '>', value: 0 },
      ],
    },
  },
  {
    rule_key: 'small_environmental_impact_assessment',
    titleIncludes: '소규모환경영향평가',
    triggers: 'review_needed',
    rationale:
      '저수지 신설이고 부지가 1ha 이상이거나, 농어촌도로이고 연장이 4km 이상이면 소규모환경영향평가 대상인지 확인이 필요합니다. 근거 초안은 환경영향평가법 시행령 별표 4입니다.',
    condition: {
      any: [
        {
          all: [
            { field: 'project_type', op: '==', value: '저수지 신설' },
            { field: 'site_area_ha', op: '>=', value: 1 },
          ],
        },
        {
          all: [
            { field: 'project_type', op: '==', value: '농어촌도로' },
            { field: 'road_length_m', op: '>=', value: 4000 },
          ],
        },
      ],
    },
  },
  {
    rule_key: 'underground_safety_impact',
    titleIncludes: '지하안전',
    triggers: 'mandatory',
    rationale: '굴착 깊이가 10m 이상이면 지하안전영향평가 대상인지 확인이 필요합니다. 근거 초안은 지하안전관리에 관한 특별법 제14조입니다.',
    condition: { field: 'excavation_depth_m', op: '>=', value: 10 },
  },
  {
    rule_key: 'military_protection_area',
    titleIncludes: '군사',
    triggers: 'mandatory',
    rationale: '군사기지·시설보호구역을 편입하면 군사 협의 대상인지 확인이 필요합니다.',
    condition: { field: 'land_types', op: 'contains', value: 'military' },
  },
  {
    rule_key: 'buried_heritage_review',
    titleIncludes: '매장',
    triggers: 'review_needed',
    rationale:
      '매장유산 분포지구이거나 부지가 30,000㎡ 이상이면 매장유산 조사 대상인지 확인이 필요합니다. 근거 초안은 매장유산 보호 및 조사에 관한 법률입니다.',
    condition: {
      any: [
        { field: 'land_types', op: 'contains', value: 'buried_heritage' },
        { field: 'site_area_m2', op: '>=', value: 30000 },
      ],
    },
  },
]
