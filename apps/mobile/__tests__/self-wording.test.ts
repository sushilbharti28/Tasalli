import { buildPreviewText } from '@/features/medicine/preview';
import { AVAILABLE_CALL_LANGUAGES } from '@/api/types';
import en from '@/i18n/en';
import hi from '@/i18n/hi';

describe('wording that works for yourself and for someone you care for', () => {
  it('no screen text assumes the person is a parent', () => {
    for (const s of [
      en.person.parent,
      en.today.noPeople,
      en.plans.one_parent,
      en.plans.two_parents,
      en.settings.privacy,
    ]) {
      expect(s).not.toMatch(/\bparents?\b|family's/i);
    }
    for (const s of [hi.person.parent, hi.settings.privacy])
      expect(s).not.toMatch(/माता-पिता|परिवार/);
    expect(en.person.nicknameSelf).toMatch(/you/);
  });

  it('only Hindi can be picked for calls today', () => {
    expect(AVAILABLE_CALL_LANGUAGES).toEqual(['hi']);
  });

  it('call preview matches the real call: greets by first name, no child, says "haan" not "le li", keeps the amount verbatim', () => {
    const text = buildPreviewText({
      fullName: 'Ramesh Sharma',
      language: 'hi',
      medicine: {
        kind: 'tablet',
        stripName: 'Amlodac',
        strengthText: '5 mg',
        spokenName: 'BP wali',
        appearance: {
          colourPrimary: 'white',
          shape: 'round',
          size: 'small',
          keptIn: 'strip',
          packColour: 'green',
        },
        schedules: [{ localTime: '09:00', amountText: '1 tablet', food: 'after' }],
      },
    });
    expect(text).toMatch(/^Namaste Ramesh ji\. Hum Tasalli app ki taraf se bol rahe hain\./);
    // D22 opening: the meal, the family's name for the medicine exactly as typed, "are you ready?"
    expect(text).toContain(
      'Hum Tasalli app ki taraf se bol rahe hain. Nashte ke baad ki dawai ka time ho gaya hai: BP wali. Kya aap abhi dawai lene ke liye taiyaar hain? Aapki dawai:',
    );
    expect(text).not.toMatch(/awaaz aa rahi/);
    expect(text).toContain('Aapki dawai: BP wali. Amlodac 5 mg, 1 tablet.');
    expect(text).toContain(
      'Yeh chhoti si safed rang ki gol goli hai. Iska patta hare rang ka hai.',
    );
    expect(text).toMatch(
      / Ab yeh dawai le lijiye, hum ruke hain\. Le lene ke baad "haan" boliye, ya 1 dabaiye\.$/,
    ); // D26
    expect(text).not.toMatch(/\ble li\b|Papa/); // "le lijiye" is fine; "le li" is never asked for
    expect(text.match(/taraf se/g)).toHaveLength(1); // only "Tasalli app ki taraf se", never a child's name
  });

  it('D20: colours in both words, capsule masculine, the name is not repeated when it is the printed name', () => {
    const text = buildPreviewText({
      fullName: 'Ramesh',
      language: 'hi',
      medicine: {
        kind: 'capsule',
        stripName: 'Pan D',
        strengthText: '40 mg',
        spokenName: 'pan d',
        appearance: {
          colourPrimary: 'orange',
          size: 'small',
          keptIn: 'strip',
          packColour: 'silver',
        },
        schedules: [{ localTime: '08:00', amountText: '1 capsule', food: 'before' }],
      },
    });
    expect(text).toContain('Aapki dawai: Pan D 40 mg, 1 capsule.');
    expect(text).toContain(
      'Yeh chhota sa narangi yaani orange rang ka capsule hai. Iska patta chaandi yaani silver rang ka hai.',
    );
  });
});
