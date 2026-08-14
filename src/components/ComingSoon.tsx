import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { Construction } from "lucide-react";

export function ComingSoon({ title, desc }: { title: string; desc: string }) {
  return (
    <>
      <PageHeader title={title} subtitle={desc} />
      <Card className="flex flex-col items-center justify-center gap-3 p-12 text-center">
        <div className="grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary">
          <Construction className="h-6 w-6" />
        </div>
        <div className="text-sm font-medium">Coming in next pass</div>
        <p className="max-w-md text-sm text-muted-foreground">
          This module is scaffolded in the database and will get its full UI in the next iteration.
        </p>
      </Card>
    </>
  );
}
