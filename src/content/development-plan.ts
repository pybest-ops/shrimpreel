// 已完成的事项必须填写完成日期，方便后台按日期展示历史。
export type DevelopmentPlanItem = {
  id: string
  title: string
  summary: string
} & (
  | { status: 'planned' | 'in_progress' | 'ready'; priority: 'high' | 'medium' | 'low' }
  | { status: 'done'; completedOn: string }
)

// 模板当前的开发计划，同优先级按维护顺序显示。派生站可替换或清空清单。
export const developmentPlan: DevelopmentPlanItem[] = [
  {
    id: 'c2pa-watermark',
    title: '接入成片签名和画面水印',
    summary: '先在 Docker 中验证 C2PA 签名和水印，再接入线上生成流程。',
    status: 'planned',
    priority: 'high',
  },
  {
    id: 'order-invoice',
    title: '订单详情提供发票下载',
    summary: '验证 Dodo 的发票下载能力，再接入订单详情页。',
    status: 'planned',
    priority: 'medium',
  },
  {
    id: 'video-sitemap',
    title: '评估视频站点地图',
    summary: '有公开视频索引需求时，再评估是否增加视频站点地图。',
    status: 'planned',
    priority: 'low',
  },
  {
    id: 'admin-runtime-settings',
    title: '后台运营设置与连接测试',
    summary: '在后台修改运营参数，并验证服务商连接。',
    status: 'done',
    completedOn: '2026-10-21',
  },
  {
    id: 'multimodal-template',
    title: '支持图片、音频和视频工具站',
    summary: '将站点模板扩展为三种工具模式，复用登录、积分、支付和后台。',
    status: 'done',
    completedOn: '2026-12-01',
  },
]
