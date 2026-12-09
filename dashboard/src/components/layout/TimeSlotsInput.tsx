import { useState } from 'react';
import { Clock, Plus, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type TimeSlotsInputProps = {
  label?: string;
  times: string[];
  onChange: (nextTimes: string[]) => void;
};

export function TimeSlotsInput({
  label = 'Daily Time Slots',
  times,
  onChange,
}: TimeSlotsInputProps) {
  const [draftTime, setDraftTime] = useState('10:00');

  const handleAdd = () => {
    const clean = draftTime.slice(0, 5);
    if (!clean) return;
    if (times.includes(clean)) return;
    onChange([...times, clean].sort());
  };

  const handleRemove = (target: string) => {
    onChange(times.filter((t) => t !== target));
  };

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input
          type="time"
          value={draftTime}
          onChange={(e) => setDraftTime(e.target.value)}
          className="w-40"
        />
        <Button type="button" variant="outline" size="sm" onClick={handleAdd}>
          <Plus />
          Add Time Slot
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5 pt-1">
        {times.length === 0 ? (
          <span className="text-xs text-muted-foreground">No recurring time slots added.</span>
        ) : (
          times.map((t) => (
            <Badge key={t} variant="secondary" className="gap-1.5 pr-1.5 font-mono text-xs">
              <Clock className="h-3 w-3" />
              {t}
              <button
                type="button"
                onClick={() => handleRemove(t)}
                className="rounded-full p-0.5 hover:bg-muted"
                aria-label={`Remove ${t}`}
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))
        )}
      </div>
    </div>
  );
}
