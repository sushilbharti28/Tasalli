import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches,
  Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { MARK_COLOURS, MAX_REPEAT_EVERY, MEALS, MEDICINE_KINDS, NO_MARK, REPEAT_UNITS, STRENGTH_PATTERN, type Meal, type RepeatUnitValue } from '@tasalli/contracts';
import { IsNotBlank } from '../common/validators';

/** v1.9 adds drops, inhaler, sachet, injection (look fields as for other). */
export const KINDS = MEDICINE_KINDS;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const COLOUR_MARKS: string[] = [...MARK_COLOURS, NO_MARK];

export class AppearanceDto {
  @IsOptional() @IsString() @MaxLength(30) colourPrimary?: string;
  @IsOptional() @IsString() @MaxLength(30) colourSecondary?: string;
  @IsOptional() @IsIn(['round', 'oval', 'long', 'square']) shape?: string;
  @IsOptional() @IsIn(['very_small', 'small', 'large']) size?: string;
  @IsOptional() @IsIn(['plain', 'line', 'letters', 'unknown']) marking?: string;
  @IsOptional() @IsIn(['strip', 'loose', 'bottle']) keptIn?: string;
  @IsOptional() @IsString() @MaxLength(30) packColour?: string;
  @IsOptional() @IsString() @MaxLength(30) printColour?: string;
  @IsOptional() @IsString() @MaxLength(30) capColour?: string;
}

/** v1.9: every N days / weeks / months from startDate. */
export class RepeatDto {
  @IsInt() @Min(1) @Max(MAX_REPEAT_EVERY) every: number;
  @IsIn(REPEAT_UNITS as unknown as string[]) unit: RepeatUnitValue;
}

export class ScheduleInputDto {
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'localTime must be HH:MM (24 hour)' }) localTime: string;
  /** Verbatim as the family entered it (safety rule 1): never parsed or changed. */
  @IsString() @IsNotBlank() @MaxLength(60) amountText: string;
  @IsIn(['before', 'after', 'with', 'any']) food: 'before' | 'after' | 'with' | 'any';
  /** The meal the family picked (v1.8); localTime must sit in its window. Null or missing = a custom time. */
  @IsOptional() @IsIn(MEALS as Meal[]) meal?: Meal | null;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsInt({ each: true }) @Min(1, { each: true }) @Max(7, { each: true })
  daysOfWeek?: number[];
  @IsOptional() @ValidateNested() @Type(() => RepeatDto) repeat?: RepeatDto | null;
  @IsOptional() @Matches(DATE, { message: 'startDate must be YYYY-MM-DD' }) startDate?: string;
  @IsOptional() @Matches(DATE, { message: 'endDate must be YYYY-MM-DD' }) endDate?: string | null;
}

export class MedicineCreateDto {
  @IsIn(KINDS) kind: (typeof KINDS)[number];
  @IsString() @IsNotBlank() @MaxLength(80) stripName: string;
  /** v1.12 (founder 4 Dec 2026): required, "<number> <unit>" ("5 mg") exactly as entered; never computed (rule 1). */
  @IsString() @MaxLength(40) @Matches(STRENGTH_PATTERN, { message: 'strengthText must be "<number> <unit>", e.g. "5 mg"' }) strengthText: string;
  @IsString() @IsNotBlank() @MinLength(1) @MaxLength(60) spokenName: string;
  @IsOptional() @ValidateNested() @Type(() => AppearanceDto) appearance?: AppearanceDto;
  @IsOptional() @IsInt() @Min(1) @Max(99) numberLabel?: number | null;
  @IsOptional() @IsBoolean() sayPrintedName?: boolean;
  /** v1.11: left out = keep the saved mark on PATCH; null = no mark. */
  @IsOptional() @IsIn(COLOUR_MARKS) colourMark?: string | null;
  @IsOptional() @IsString() @MaxLength(200) extraInstruction?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @ValidateNested({ each: true }) @Type(() => ScheduleInputDto)
  schedules: ScheduleInputDto[];
}

/** Appearance fields that make no sense for a kind are rejected rather than silently stored. */
/**
 * v1.6: the look fields the reminder call describes must be there (the app's add-medicine form already asks for them).
 * Mirrors apps/mobile/src/features/medicine/draft.ts (steps "looks" and "kept"). A strip also needs its colour.
 */
export const REQUIRED_FOR_KIND: Record<(typeof KINDS)[number], (keyof AppearanceDto)[]> = {
  tablet: ['colourPrimary', 'shape', 'size', 'keptIn'],
  capsule: ['colourPrimary', 'size', 'keptIn'],
  syrup: ['keptIn', 'packColour'],
  // v1.11: the colour the call says for each (pill bottles: see medicines.service validate).
  drops: ['packColour'],
  inhaler: ['colourPrimary'],
  sachet: ['packColour'],
  injection: ['colourPrimary'],
  other: [],
};

export const NOT_FOR_KIND: Record<(typeof KINDS)[number], (keyof AppearanceDto)[]> = {
  // v1.11: capColour is allowed for pills kept in a bottle.
  tablet: ['colourSecondary'],
  capsule: [],
  // colourPrimary is allowed for a syrup: the app sends the bottle's label colour there (appearance only, rule 2).
  syrup: ['colourSecondary', 'shape', 'size', 'marking'],
  drops: [],
  inhaler: [],
  sachet: [],
  injection: [],
  other: [],
};

export class TellApartMedicineDto {
  @IsString() id: string;
  @IsOptional() @IsInt() @Min(1) @Max(99) numberLabel?: number;
  @IsOptional() @IsIn(COLOUR_MARKS) colourMark?: string;
}

/** v1.11: how the family tells one look-alike group apart, for all its medicines in one change. */
export class TellApartDto {
  @IsIn(['number_label', 'colour_mark', 'say_printed_name']) method: 'number_label' | 'colour_mark' | 'say_printed_name';
  @IsArray() @ArrayMinSize(2) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => TellApartMedicineDto)
  medicines: TellApartMedicineDto[];
}
