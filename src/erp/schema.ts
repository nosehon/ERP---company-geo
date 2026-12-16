export interface ErpSchema {
  gps: {
    doctype: string;
    fields: {
      name: string;
      imei: string;
      sim: string;
      gsm: string;
      vehicleCode: string;
      assigned: string | null;
      status: string | null;
      owner: string;
      modifiedBy: string;
      modified: string;
    };
    availableValues: readonly string[];
    inactiveValues: readonly string[];
  };
  vehicle: {
    doctype: string;
    fields: {
      name: string;
      plate: string;
      chassis: string | null;
      customerCode: string;
      brand: string | null;
      model: string | null;
      year: string | null;
      originCode: string | null;
      status: string | null;
      gpsRows: readonly string[];
      gpsCode: string;
      gpsImei: string;
      accessories: string | null;
    };
    activeValues: readonly string[];
    inactiveValues: readonly string[];
  };
  customer: {
    doctype: string;
    fields: {
      name: string;
      document: string;
      documentType: string;
      businessName: string;
      displayName: string;
      username: string;
      businessGroup: string;
      businessNameGe: string;
      status: string | null;
    };
  };
  customerManagement: {
    doctype: string;
    fields: {
      name: string;
      customerCode: string;
      customerDocumentType: string;
      customerDocument: string;
      customerName: string;
      customerUser: string;
      endpointOrigin: string;
      isRedsatelCustomer: string;
      businessCode: string;
      businessDocument: string;
      businessName: string;
      businessUser: string;
      primaryContact: string;
      primaryContactName: string;
      primaryContactNumber: string;
      lastModificationTime: string;
      contracts: string;
      services: string;
      namingSeries: string;
      owner: string;
      modifiedBy: string;
      modified: string;
    };
  };
  dynamicLink: {
    doctype: string;
    fields: {
      parent: string;
      linkDoctype: string;
      linkName: string;
      parentType: string;
    };
  };
  contact: {
    doctype: string;
    fields: {
      name: string;
      customerCode: string;
      firstName: string;
      phones: string;
      phone: string;
      emails: string;
      email: string;
      primary: string | null;
    };
  };
  annex: {
    doctype: string;
    parentDoctype: string;
    fields: {
      name: string;
      parent: string;
      vehicleCode: string;
      vehiclePlate: string;
      status: string;
      serviceCode: string;
      serviceName: string;
      brand: string;
      model: string;
      year: string;
      vehicleType: string;
      startDate: string;
      endDate: string;
    };
    activeValues: readonly string[];
    inactiveValues: readonly string[];
  };
  contract: {
    doctype: string;
    fields: {
      name: string;
      status: string;
      businessName: string;
      startDate: string;
      endDate: string;
      owner: string;
      modifiedBy: string;
      modified: string;
    };
    activeValues: readonly string[];
    inactiveValues: readonly string[];
  };
  version: {
    doctype: string;
    fields: {
      docname: string;
      owner: string;
      creation: string;
      data: string;
    };
  };
}

// Candidate map copied from read-only calls in the reference application.
// The availability and active-state fields remain deliberately unresolved.
export const referenceSchema: ErpSchema = {
  gps: {
    doctype: "GPS V2",
    fields: {
      name: "name",
      imei: "imei",
      sim: "sim_card_id",
      gsm: "gsm_number",
      vehicleCode: "vehicle_code",
      assigned: "assigned",
      status: null,
      owner: "owner",
      modifiedBy: "modified_by",
      modified: "modified",
    },
    availableValues: [],
    inactiveValues: [],
  },
  vehicle: {
    doctype: "Vehiculo V2",
    fields: {
      name: "name",
      plate: "plate",
      chassis: null,
      customerCode: "customer_code",
      brand: "brand",
      model: "model",
      year: "year",
      originCode: "origin_code",
      status: null,
      gpsRows: ["tb_gps"],
      gpsCode: "gps_code",
      gpsImei: "gps_imei",
      accessories: "tb_accesories",
    },
    activeValues: [],
    inactiveValues: [],
  },
  customer: {
    doctype: "Customer",
    fields: {
      name: "name",
      document: "customer_code",
      documentType: "document_type",
      businessName: "business_name",
      displayName: "customer_name",
      username: "customer_user",
      businessGroup: "business_group",
      businessNameGe: "business_name_ge",
      status: null,
    },
  },
  customerManagement: {
    doctype: "Gestiones Cliente",
    fields: {
      name: "name",
      customerCode: "customer_code",
      customerDocumentType: "customer_document_type",
      customerDocument: "customer_document",
      customerName: "customer_name",
      customerUser: "customer_user",
      endpointOrigin: "endpoint_origin",
      isRedsatelCustomer: "is_redsatel_customer",
      businessCode: "business_code",
      businessDocument: "business_document",
      businessName: "business_name",
      businessUser: "business_user",
      primaryContact: "customer_primary_contact",
      primaryContactName: "primary_contact_name",
      primaryContactNumber: "primary_contact_number",
      lastModificationTime: "last_modification_time",
      contracts: "tb_contracts",
      services: "tb_services",
      namingSeries: "naming_series",
      owner: "owner",
      modifiedBy: "modified_by",
      modified: "modified",
    },
  },
  dynamicLink: {
    doctype: "Dynamic Link",
    fields: {
      parent: "parent",
      linkDoctype: "link_doctype",
      linkName: "link_name",
      parentType: "parenttype",
    },
  },
  contact: {
    doctype: "Contact",
    fields: {
      name: "name",
      customerCode: "customer_code",
      firstName: "first_name",
      phones: "tb_number",
      phone: "contact_number",
      emails: "tb_email",
      email: "contact_email",
      primary: "is_primary_contact",
    },
  },
  annex: {
    doctype: "Anexo Contrato",
    parentDoctype: "ContratoV2",
    fields: {
      name: "name",
      parent: "parent",
      vehicleCode: "vehicle_code",
      vehiclePlate: "vehicle_plate",
      status: "vehicle_status",
      serviceCode: "service_code",
      serviceName: "service_name",
      brand: "vehicle_brand",
      model: "vehicle_model",
      year: "vehicle_year",
      vehicleType: "vehicle_type",
      startDate: "start_date",
      endDate: "end_date",
    },
    activeValues: [],
    inactiveValues: [],
  },
  contract: {
    doctype: "ContratoV2",
    fields: {
      name: "name",
      status: "contract_status",
      businessName: "business_name",
      startDate: "start_date",
      endDate: "end_date",
      owner: "owner",
      modifiedBy: "modified_by",
      modified: "modified",
    },
    activeValues: [],
    inactiveValues: [],
  },
  version: {
    doctype: "Version",
    fields: {
      docname: "docname",
      owner: "owner",
      creation: "creation",
      data: "data",
    },
  },
};

export class ErpSchemaUnconfirmedError extends Error {
  constructor() {
    super("El esquema ERPNext aún no fue confirmado.");
    this.name = "ErpSchemaUnconfirmedError";
  }
}

export function getConfirmedSchema(confirmed: string | undefined): ErpSchema {
  if (confirmed !== "true") throw new ErpSchemaUnconfirmedError();
  return referenceSchema;
}
