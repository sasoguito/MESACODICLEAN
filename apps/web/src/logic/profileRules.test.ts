import assert from "node:assert/strict";
import test from "node:test";

import {
  buildProfilePatch,
  isTenDigitPhone,
  nationalPhoneDigits,
  validateProfileDraft,
} from "./profileRules.ts";

test("isTenDigitPhone solo acepta 10 dígitos", () => {
  assert.equal(isTenDigitPhone("5512345678"), true);
  assert.equal(isTenDigitPhone("55 1234 5678"), true);
  assert.equal(isTenDigitPhone("551234567"), false);
  assert.equal(isTenDigitPhone("55123456789"), false);
});

test("validateProfileDraft exige nombres y teléfono", () => {
  assert.equal(validateProfileDraft({
    businessName: "A",
    ownerName: "Ana",
    ownerPhone: "5512345678",
    backupPhone: "",
  }).ok, false);

  assert.equal(validateProfileDraft({
    businessName: "Tacos",
    ownerName: "A",
    ownerPhone: "5512345678",
    backupPhone: "",
  }).ok, false);

  const shortPhone = validateProfileDraft({
    businessName: "Tacos",
    ownerName: "Ana",
    ownerPhone: "551234567",
    backupPhone: "",
  });
  assert.equal(shortPhone.ok, false);
  if (!shortPhone.ok) assert.match(shortPhone.error, /10 dígitos/);
});

test("validateProfileDraft acepta respaldo vacío o de 10 dígitos", () => {
  assert.deepEqual(
    validateProfileDraft({
      businessName: "Tacos",
      ownerName: "Ana",
      ownerPhone: "5512345678",
      backupPhone: "",
    }),
    { ok: true },
  );
  const badBackup = validateProfileDraft({
    businessName: "Tacos",
    ownerName: "Ana",
    ownerPhone: "5512345678",
    backupPhone: "55",
  });
  assert.equal(badBackup.ok, false);
});

test("buildProfilePatch solo manda campos cambiados", () => {
  const current = {
    name: "Tacos",
    owner_name: "Ana",
    owner_phone: "+525512345678",
    backup_phone: null as string | null,
    photo_url: null as string | null,
  };
  const empty = buildProfilePatch(
    {
      businessName: "Tacos",
      ownerName: "Ana",
      ownerPhone: "5512345678",
      backupPhone: "",
      photoUrl: null,
    },
    current,
  );
  assert.deepEqual(empty, {});

  const patch = buildProfilePatch(
    {
      businessName: "Tacos Norte",
      ownerName: "Ana",
      ownerPhone: "5512345678",
      backupPhone: "5598765432",
      photoUrl: "data:image/jpeg;base64,abc",
    },
    current,
  );
  assert.equal(patch.name, "Tacos Norte");
  assert.equal(patch.owner_name, undefined);
  assert.equal(patch.owner_phone, undefined);
  assert.equal(patch.backup_phone, "5598765432");
  assert.equal(patch.photo_url, "data:image/jpeg;base64,abc");
  assert.equal(nationalPhoneDigits(current.owner_phone), "5512345678");
});
