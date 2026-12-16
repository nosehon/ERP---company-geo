// Synthetic fixtures only. These values do not belong to real ERPNext records.
export const gpsAvailable = {
  data: [
    {
      name: "GPS-SYN-001",
      imei: "000000000000001",
      sim_card_id: "SIM-SYN-001",
      gsm_number: "0000000000",
      status: "Enabled",
      assigned: 0,
      vehicle_code: "",
      owner: "fixture-owner",
      modified_by: "fixture-editor",
      modified: "2026-01-01 00:00:00",
      internal_note: "must not be returned",
    },
  ],
};

export const gpsAssigned = {
  data: [
    {
      name: "GPS-SYN-002",
      imei: "000000000000002",
      sim_card_id: "SIM-SYN-002",
      gsm_number: "0000000000",
      status: "Enabled",
      assigned: 1,
      vehicle_code: "VEH-SYN-001",
      owner: "fixture-owner",
      modified_by: "fixture-editor",
      modified: "2026-01-02 00:00:00",
    },
  ],
};

export const gpsInactive = {
  data: [
    {
      name: "GPS-SYN-003",
      imei: "000000000000003",
      sim_card_id: "SIM-SYN-003",
      gsm_number: "0000000000",
      status: "Disabled",
      assigned: 0,
      vehicle_code: "",
    },
  ],
};

export const gpsUnknownStatus = {
  data: [
    {
      name: "GPS-SYN-009",
      imei: "000000000000009",
      status: "Synthetic future ERP state",
      vehicle_code: "",
    },
  ],
};

export const vehicleAssigned = {
  data: [
    {
      name: "VEH-SYN-001",
      plate: "TEST-001",
      chassis: "CHASSIS-SYN-001",
      customer_code: "CUSTOMER-SYN-001",
      origin_code: "CONTRACT-SYN-001",
      brand: "Marca sintética",
      model: "Modelo de prueba",
      year: "2025",
      status: "Enabled",
      tb_gps: [
        {
          gps_code: "GPS-SYN-002",
          gps_imei: "000000000000002",
          private_field: "omit",
        },
      ],
    },
  ],
};

export const vehicleWithoutGps = {
  data: [
    {
      name: "VEH-SYN-002",
      plate: "TEST-002",
      chassis: "CHASSIS-SYN-002",
      customer_code: "CUSTOMER-SYN-001",
      origin_code: "CONTRACT-SYN-001",
      brand: "Marca sintética",
      model: "Modelo sin GPS",
      year: "2024",
      status: "Enabled",
      tb_gps: [],
    },
  ],
};

export const customerWithContactAndFleet = {
  customer: {
    data: [
      {
        name: "CUSTOMER-SYN-001",
        customer_code: "00000000000",
        document_type: "RUC",
        business_name: "Empresa de prueba ficticia",
        customer_name: "Cliente sintético",
        customer_user: "usuario@example.invalid",
        business_group: "GROUP-SYN-001",
      },
    ],
  },
  dynamicLinks: {
    data: [
      {
        parent: "CONTACT-SYN-001",
        link_doctype: "Customer",
        link_name: "CUSTOMER-SYN-001",
        parenttype: "Contact",
      },
    ],
  },
  contact: {
    data: [
      {
        name: "CONTACT-SYN-001",
        customer_code: "CUSTOMER-SYN-001",
        first_name: "Contacto sintético",
        is_primary_contact: 1,
        tb_number: [{ contact_number: "000000000", private_field: "omit" }],
        tb_email: [
          { contact_email: "contacto@example.invalid", private_field: "omit" },
        ],
      },
      {
        name: "CONTACT-SYN-002",
        customer_code: "CUSTOMER-SYN-001",
        first_name: "",
        is_primary_contact: 0,
        tb_number: [],
        tb_email: [],
      },
    ],
  },
  vehicles: {
    data: [vehicleAssigned.data[0]],
  },
};

export const syntheticDniCustomer = {
  data: [
    {
      name: "CUSTOMER-SYN-002",
      customer_code: "00000000",
      document_type: "DNI",
      business_name: "Cliente DNI de prueba",
      customer_name: "Cliente sintético DNI",
    },
  ],
};

export const emptyResult = { data: [] };

export const erpServerError = {
  status: 500,
  body: JSON.stringify({ exception: "SyntheticERPError: fixture only" }),
};

export const erpUnauthorized = {
  status: 401,
  body: JSON.stringify({ message: "Synthetic authentication failure" }),
};

export const erpMalformedJson = "{synthetic invalid JSON";
