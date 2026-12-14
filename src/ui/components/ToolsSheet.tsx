/**
 * Tools sheet: shift templates and rotation, calendar files, the holiday
 * credit year tracker, the year-round trackers (työssäoloehto, commuting
 * deduction, shift-work load, milestones) and the custom TES builder.
 */
import { useTranslation } from 'react-i18next';
import { TOOL_IDS, useAppStore, type ToolId } from '../../store/useAppStore';
import { Sheet } from './Sheet';
import { AnnualLeaveTool } from './tools/AnnualLeaveTool';
import { CalendarFileTool } from './tools/CalendarFileTool';
import { CommuteTool } from './tools/CommuteTool';
import { CustomTesTool } from './tools/CustomTesTool';
import { EmployerTool } from './tools/EmployerTool';
import { EmploymentConditionTool } from './tools/EmploymentConditionTool';
import { MilestonesTool } from './tools/MilestonesTool';
import { TemplatesTool } from './tools/TemplatesTool';
import { WellbeingTool } from './tools/WellbeingTool';

const TOOLS: Record<ToolId, () => React.JSX.Element | null> = {
  templates: TemplatesTool,
  calendarFile: CalendarFileTool,
  annualLeave: AnnualLeaveTool,
  employmentCondition: EmploymentConditionTool,
  commute: CommuteTool,
  wellbeing: WellbeingTool,
  milestones: MilestonesTool,
  employer: EmployerTool,
  customTes: CustomTesTool,
};

export function ToolsSheet() {
  const { t } = useTranslation();
  const tool = useAppStore((s) => s.toolsSheet);
  const openTools = useAppStore((s) => s.openTools);
  const close = useAppStore((s) => s.closeTools);
  if (!tool) return null;
  const Tool = TOOLS[tool];
  return (
    <Sheet eyebrow={t('ui.tools.eyebrow')} title={t(`ui.tools.names.${tool}`)} onClose={close} wide>
      <nav className="tools-tabs" aria-label={t('ui.tools.eyebrow')}>
        {TOOL_IDS.map((id) => (
          <button key={id} type="button" className="typeb" aria-pressed={id === tool} onClick={() => openTools(id)}>
            {t(`ui.tools.names.${id}`)}
          </button>
        ))}
      </nav>
      <Tool key={tool} />
    </Sheet>
  );
}
