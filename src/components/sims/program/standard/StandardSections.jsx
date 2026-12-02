import CollapsibleSection from "@/components/global/CollapsibleSection";

export default function StandardSections({ sections }) {
  return (
    <div className="flex flex-col mt-3 p-3">
      {sections.map((section) => (
        <CollapsibleSection key={section.id} title={section.title} defaultExpanded>
          <p className="px-2 py-3 text-[17px] text-slate-500">—</p>
        </CollapsibleSection>
      ))}
    </div>
  );
}
