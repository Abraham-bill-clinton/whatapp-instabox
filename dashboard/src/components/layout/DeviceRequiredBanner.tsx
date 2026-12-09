import { Smartphone } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type DeviceRequiredBannerProps = {
  title?: string;
  description?: string;
};

export function DeviceRequiredBanner({
  title = 'No WhatsApp Device Linked',
  description = 'Pair a WhatsApp device using the "Pair WhatsApp" button in the top-right to view device-specific logs, errors, groups, and posted statuses.',
}: DeviceRequiredBannerProps) {
  return (
    <Card className="border-dashed">
      <CardHeader className="items-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Smartphone className="h-6 w-6" />
        </div>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription className="max-w-md">{description}</CardDescription>
      </CardHeader>
      <CardContent />
    </Card>
  );
}
