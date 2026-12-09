import { readFileSync } from "node:fs";
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from "@firebase/rules-unit-testing";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from "firebase/firestore";

const PROJECT_ID = "demo-confirmseat";
let env;

const passengerA = () =>
  env.authenticatedContext("passengerA", {
    email: "a@test.com",
    email_verified: true,
  }).firestore();

const passengerB = () =>
  env.authenticatedContext("passengerB", {
    email: "b@test.com",
    email_verified: true,
  }).firestore();

const operatorA = () =>
  env.authenticatedContext("operatorA", {
    email: "opA@test.com",
    email_verified: true,
  }).firestore();

const operatorB = () =>
  env.authenticatedContext("operatorB", {
    email: "opB@test.com",
    email_verified: true,
  }).firestore();

const admin = () =>
  env.authenticatedContext("adminA", {
    email: "admin@test.com",
    email_verified: true,
  }).firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules: readFileSync("firestore.rules.test", "utf8"),
    },
  });

  await env.clearFirestore();

  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    await setDoc(doc(db, "users/passengerB"), {
      fullName: "Passenger B",
      email: "b@test.com",
    });

    await setDoc(doc(db, "users/operatorA"), {
      fullName: "Operator A",
    });

    await setDoc(doc(db, "users/operatorB"), {
      fullName: "Operator B",
    });

    await setDoc(doc(db, "admins/adminA"), {
      enabled: true,
    });

    await setDoc(doc(db, "operatorApplications/operatorA"), {
      uid: "operatorA",
      status: "APPROVED",
    });

    await setDoc(doc(db, "operatorApplications/operatorB"), {
      uid: "operatorB",
      status: "APPROVED",
    });

    await setDoc(doc(db, "vehicles/vehicleB"), {
      id: "vehicleB",
      operatorId: "operatorB",
      regNo: "UP00AB0000",
      status: "APPROVED",
    });

    await setDoc(doc(db, "bookings/bookingB"), {
      passengerId: "passengerB",
      operatorId: "operatorB",
      status: "CONFIRMED",
    });
  });
});

after(async () => {
  await env.cleanup();
});

test("Passenger A can create and read their own profile", async () => {
  const db = passengerA();

  await assertSucceeds(
    setDoc(doc(db, "users/passengerA"), {
      fullName: "Passenger A",
      email: "a@test.com",
    })
  );

  await assertSucceeds(
    getDoc(doc(db, "users/passengerA"))
  );
});

test("Passenger A cannot read or modify Passenger B profile", async () => {
  const db = passengerA();

  await assertFails(
    getDoc(doc(db, "users/passengerB"))
  );

  await assertFails(
    updateDoc(doc(db, "users/passengerB"), {
      fullName: "Hacked",
    })
  );
});

test("Passenger A cannot read Passenger B booking", async () => {
  await assertFails(
    getDoc(doc(passengerA(), "bookings/bookingB"))
  );
});

test("Approved Operator A can create their own trip", async () => {
  const db = operatorA();

  await assertSucceeds(
    setDoc(doc(db, "trips/tripA"), {
      id: "tripA",
      operatorId: "operatorA",
      vehicleId: "vehicleA",
      operatorName: "Operator A",
      vehicleModel: "Car",
      regNo: "UP00AA0000",
      originId: "lucknow",
      destinationId: "azamgarh",
      departureTime: "08:00",
      estimatedArrivalTime: "12:00",
      date: "2026-12-20",
      farePerKm: 2,
      baseFare: 100,
      acceptedPaymentMethods: ["CASH"],
      status: "SCHEDULED",
      safetyInspectionCompleted: true,
    })
  );
});

test("Operator A cannot modify Operator B vehicle", async () => {
  await assertFails(
    updateDoc(doc(operatorA(), "vehicles/vehicleB"), {
      regNo: "UP00HACKED",
    })
  );
});

test("Admin can read Passenger B booking", async () => {
  await assertSucceeds(
    getDoc(doc(admin(), "bookings/bookingB"))
  );
});

test("Unverified user cannot read protected profile", async () => {
  const db = env.authenticatedContext("unverifiedUser", {
    email: "unverified@test.com",
    email_verified: false,
  }).firestore();

  await assertFails(
    getDoc(doc(db, "users/passengerB"))
  );
});

test("Passenger can create a valid booking with ₹20 advance per seat", async () => {
  const db = passengerA();

  await assertSucceeds(
    setDoc(doc(db, "bookings/validBookingA"), {
      passengerId: "passengerA",
      operatorId: "operatorA",
      tripId: "tripA",
      vehicleId: "vehicleA",
      seats: ["A1"],
      groupSize: 1,
      originId: "lucknow",
      destinationId: "azamgarh",
      originSeq: 1,
      destSeq: 2,
      totalFare: 100,
      advancePaid: 20,
      balanceDue: 80,
      paymentStatus: "ADVANCE_PAID",
      balanceStatus: "PENDING",
      status: "CONFIRMED",
      operatorReportedCollected: false,
    })
  );
});

test("Passenger cannot create booking with incorrect advance payment", async () => {
  const db = passengerA();

  await assertFails(
    setDoc(doc(db, "bookings/invalidBookingA"), {
      passengerId: "passengerA",
      operatorId: "operatorA",
      tripId: "tripA",
      vehicleId: "vehicleA",
      seats: ["A1", "A2"],
      groupSize: 2,
      originId: "lucknow",
      destinationId: "azamgarh",
      originSeq: 1,
      destSeq: 2,
      totalFare: 200,
      advancePaid: 20,
      balanceDue: 180,
      paymentStatus: "ADVANCE_PAID",
      balanceStatus: "PENDING",
      status: "CONFIRMED",
      operatorReportedCollected: false,
    })
  );
});

test("Passenger cannot change booking fare after creation", async () => {
  await assertFails(
    updateDoc(doc(passengerA(), "bookings/validBookingA"), {
      totalFare: 500,
    })
  );
});

test("Passenger can cancel their own booking", async () => {
  await assertSucceeds(
    updateDoc(doc(passengerB(), "bookings/bookingB"), {
      status: "CANCELLED",
      updatedAt: new Date(),
    })
  );
});

test("Operator can report collection of booking balance", async () => {
  await assertSucceeds(
    updateDoc(doc(operatorB(), "bookings/bookingB"), {
      balanceStatus: "PAID",
      operatorReportedCollected: true,
      updatedAt: new Date(),
    })
  );
});

test("Operator cannot change passenger ownership of a booking", async () => {
  await assertFails(
    updateDoc(doc(operatorB(), "bookings/bookingB"), {
      passengerId: "operatorB",
      operatorReportedCollected: true,
    })
  );
});

test("Pending operator cannot publish a trip", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), "operatorApplications/pendingOperator"),
      {
        uid: "pendingOperator",
        status: "PENDING",
      }
    );
  });

  const db = env.authenticatedContext("pendingOperator", {
    email: "pending@test.com",
    email_verified: true,
  }).firestore();

  await assertFails(
    setDoc(doc(db, "trips/pendingTrip"), {
      id: "pendingTrip",
      operatorId: "pendingOperator",
      vehicleId: "vehiclePending",
      status: "SCHEDULED",
    })
  );
});

test("Operator cannot approve their own application", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), "operatorApplications/operatorSelf"),
      {
        uid: "operatorSelf",
        status: "PENDING",
      }
    );
  });

  const db = env.authenticatedContext("operatorSelf", {
    email: "self@test.com",
    email_verified: true,
  }).firestore();

  await assertFails(
    updateDoc(doc(db, "operatorApplications/operatorSelf"), {
      status: "APPROVED",
      reviewedBy: "operatorSelf",
    })
  );
});

test("Passenger cannot approve an operator application", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), "operatorApplications/passengerTarget"),
      {
        uid: "passengerTarget",
        status: "PENDING",
      }
    );
  });

  await assertFails(
    updateDoc(doc(passengerA(), "operatorApplications/passengerTarget"), {
      status: "APPROVED",
      reviewedBy: "passengerA",
    })
  );
});

test("Non-admin cannot create an admin record", async () => {
  await assertFails(
    setDoc(doc(passengerA(), "admins/passengerA"), {
      enabled: true,
    })
  );
});

test("Admin can approve a pending operator application", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), "operatorApplications/approvalTarget"),
      {
        uid: "approvalTarget",
        fullName: "Approval Target",
        email: "target@test.com",
        status: "PENDING",
      }
    );
  });

  await assertSucceeds(
    updateDoc(doc(admin(), "operatorApplications/approvalTarget"), {
      status: "APPROVED",
      reviewedBy: "adminA",
    })
  );
});

test("Operator A cannot modify Operator B trip", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), "trips/tripOwnedByB"),
      {
        id: "tripOwnedByB",
        operatorId: "operatorB",
        status: "SCHEDULED",
      }
    );
  });

  await assertFails(
    updateDoc(doc(operatorA(), "trips/tripOwnedByB"), {
      status: "IN_PROGRESS",
      startedAt: new Date(),
    })
  );
});
