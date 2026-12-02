

export const COUNTRIES = []
export const BOM_UNITS = []
export const CURRENCIES = []
export const ASSET_CLASSES = [
    "Vehicles",
    "Machinery and equipment",
    "Computer equipment",
    "Office furniture and equipment",
    "Laboratory and workshop equipment",
    "Buildings and construction",
    "Software and licenses (amortization)",
]
export const INSTALLED_CAPACITY_CATEGORIES = [
    "Physical",
    "Operation",
    "Capacity",
]
export const EXPENSE_CATEGORIES = [
    "Utilities",
    "Property",
    "Administrative expenses",
    "Marketing",
    "Academic",
    "Other services",
    "Other",
]

export function buildEmptyCanonicalBusinessModel() {
    return {
        metadata: {
            standard_version: "",
        },

        general: {
            company_name: "",
            business_family: "",
            country: "",
            currency: "",
            first_projection_year: 0,
            projection_horizon: 0,
            first_operating_year: 0,
            operations_start_month: 0,
            initial_cash_balance: 0,
        },
    
        premises: {
            macroeconomic_assumptions: {
                exchange_rate: [0.00],
                central_bank_policy_rate: [0.00],
                interbank_rate_28_days: [0.00],
                average_cost_of_funds: [0.00],
                treasury_bill_rate_28_days: [0.00],
                us_dollar_reference_rate: [0.00],
                // change to inflation_domestic and inflation_abroad
                inflation_mexico: [0.00],
                inflation_abroad: [0.00],
            },
            taxes: {
                income_tax_rate: [0.00],
                employee_profit_sharing_rate: [0.00],
                asset_tax_rate: [0.00],
            },
            project_evaluation: {
                minimum_market_rate: [0.00],
                risk_premium: [0.00],
            },
            operating_policies: {
                inventory: [0.00],
                accounts_payable: [0.00],
                accounts_receivable: [0.00],
                short_term_liabilities: [0.00],
                direct_cost: [0.00],
                indirect_cost: [0.00],
                selling_expenses: [0.00],
                admin_expenses: [0.00],
                annual_salary_increase: [0.00],
                real_salary_increase: [0.00],
                real_tuition_increase: [0.00],
                collection_days: [0.00],
                payment_days: [0.00],
            },
            depreciation_rates: {
                land: [0.00],
                buildings: [0.00],
                machinery: [0.00],
                vehicles: [0.00],
                computer_equipment: [0.00],
                furniture: [0.00],
                software: [0.00],
                lab_equipment: [0.00],
            },
        },

        demand: {
            seasonality: [0.00],
            // Year-1 volumes from Monthly seasonality. One series for the workbook, not per product.
            monthly_sales: [0],
            historical_sales: [
                {
                    key: "",
                    year: 0,
                    product: "",
                    volume: 0.00
                },
            ],
        },

        // Income that is not volume × price.
        other_income: [
            {
                key: "",
                item: "",
                category: "",
                unit: "",
                amount: [0.00],
            },
        ],

        // Named scalars from Bill of Materials › Direct cost parameters.
        // A value that is only the sum of component costs is not stored.
        direct_cost_params: [
            {
                key: "",
                name: "",
                value: 0.00,
                unit: "",
            },
        ],

        products_and_services: [
            {
                key: "",
                name: "",
                unit: "",
                sales_volume: {
                    key: "",
                    category: "",
                    unit: "",
                    volume_by_unit: [0.00],
                },
                sales_price: {
                    key: "",
                    category: "",
                    unit: "",
                    price_by_unit: [0.00],
                },
                bom: [
                    {
                        key: "",
                        component: "",
                        quantity: 0,
                        unit: "",
                        cost: 0.00,
                        yield: 0,
                        category: "",
                    }
                ]
            },
        ],

        investment: {
            fixed_assets: [
                {
                    key: "",
                    description: "",
                    class: "",
                    purchase_year: 0,
                    quantity: 0,
                    cost: 0.00,
                },
            ],
            capex: [
                {
                    key: "",
                    description: "",
                    category: "",
                    unit: "",
                    amount: [0.00],
                },
            ],
        },

        capacity: {
            installed: [
                {
                    key: "",
                    description: "",
                    category: "",
                    unit: "",
                    amount: [0.00],
                }
            ],
            processes: [
                {
                    key: "",
                    description: "",
                    process_time: 0,
                    operators: 0,
                    // cycle_time: 0,  DERIVED
                    unit: "",
                    efficiency: [0.00]
                },
            ],
        },

        employees: {
            positions: [
                {
                    key: "",
                    description: "",
                    area: "",
                    classification: "",
                    base_salary: 0.00,
                    social_security: 0.00,
                    housing_fund: 0.00,
                    state_payroll_tax: 0.00,
                    grocery_vouchers: 0.00,
                    savings_fund: 0.00,
                    cafeteria: 0.00,
                    other: 0.00,
                    christmas_bonus: 0.00,
                    vacation_days: 0,
                    vacation_premium: 0.00,
                    income_tax_withheld: 0.00,
                }
            ],
            headcounts: [
                {
                    key: "",
                    description: "",
                    category: "",
                    unit: "",
                    amount: [0]
                },
            ],
        },

        services: [
            {
                key: "",
                description: "",
                category: "",
                unit: "",
                amount: [0.00]
            },
        ],

        financing: {
            loans: [
                {
                    key: "",
                    description: "",
                    repayment_method: "",
                    drawdown_year: 0,
                    fixed_amount: 0,
                    percent_invested: 0.00,
                    base_rate: "",
                    fixed_rate: 0.00,
                    term: 0,
                    principal_grace_period: 0,
                },
            ],
            capital_contributions: [
                {
                    key: "",
                    description: "",
                    category: "",
                    unit: "",
                    amount: [0.00],
                },
            ],
        }
    }
}