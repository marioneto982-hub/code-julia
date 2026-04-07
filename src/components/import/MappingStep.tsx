import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { IMPORT_FIELDS } from '@/lib/import-utils';
import { AlertTriangle, CheckCircle } from 'lucide-react';

interface MappingStepProps {
  headers: string[];
  previewRows: string[][];
  mapping: Record<number, string>;
  onMappingChange: (mapping: Record<number, string>) => void;
}

export function MappingStep({ headers, previewRows, mapping, onMappingChange }: MappingStepProps) {
  const mappedFieldIds = new Set(Object.values(mapping));
  const unmappedRequired = IMPORT_FIELDS.filter(f => f.required && !mappedFieldIds.has(f.id));

  const handleChange = (colIdx: number, fieldId: string) => {
    const newMapping = { ...mapping };
    if (fieldId === '__ignore__') {
      delete newMapping[colIdx];
    } else {
      Object.keys(newMapping).forEach(k => {
        if (newMapping[parseInt(k)] === fieldId) delete newMapping[parseInt(k)];
      });
      newMapping[colIdx] = fieldId;
    }
    onMappingChange(newMapping);
  };

  return (
    <div className="space-y-4">
      {unmappedRequired.length > 0 && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="p-3 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />
            <span className="text-sm">Campos obrigatórios não mapeados: <strong>{unmappedRequired.map(f => f.label).join(', ')}</strong></span>
          </CardContent>
        </Card>
      )}

      <div className="overflow-auto max-h-[500px] border rounded-lg">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-[80px] sticky left-0 bg-muted z-20">Linha</TableHead>
              {headers.map((h, i) => (
                <TableHead key={i} className="min-w-[160px] text-center">{h}</TableHead>
              ))}
            </TableRow>
            <TableRow>
              <TableHead className="sticky left-0 bg-background z-20 text-xs text-muted-foreground">Mapear para</TableHead>
              {headers.map((_, colIdx) => (
                <TableHead key={colIdx} className="p-1">
                  <Select value={mapping[colIdx] || '__ignore__'} onValueChange={(v) => handleChange(colIdx, v)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__ignore__">— Ignorar —</SelectItem>
                      {IMPORT_FIELDS.map(field => (
                        <SelectItem key={field.id} value={field.id} disabled={mappedFieldIds.has(field.id) && mapping[colIdx] !== field.id}>
                          {field.label}{field.required ? ' *' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {previewRows.map((row, rowIdx) => (
              <TableRow key={rowIdx}>
                <TableCell className="text-xs text-muted-foreground sticky left-0 bg-background">{rowIdx + 1}</TableCell>
                {headers.map((_, colIdx) => (
                  <TableCell key={colIdx} className="text-xs max-w-[160px] truncate">{row[colIdx] || ''}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex gap-2 flex-wrap">
        {IMPORT_FIELDS.filter(f => f.required).map(f => (
          <Badge key={f.id} variant={mappedFieldIds.has(f.id) ? 'default' : 'destructive'} className="gap-1">
            {mappedFieldIds.has(f.id) ? <CheckCircle className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
            {f.label}
          </Badge>
        ))}
      </div>
    </div>
  );
}
