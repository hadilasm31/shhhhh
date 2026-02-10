// supabase-init.js
// Gestionnaire Supabase pour LAMITI SHOP

class SupabaseManager {
    constructor() {
        this.client = null;
        this.isConnected = false;
        this.retryCount = 0;
        this.maxRetries = 3;
        this.retryDelay = 1000;
        
        this.init();
    }

    async init() {
        try {
            if (!window.supabase) {
                console.error('Supabase non chargé. Veuillez inclure le script Supabase.');
                return;
            }

            if (!window.CONFIG || !window.CONFIG.supabase) {
                console.error('Configuration Supabase manquante dans config.js');
                return;
            }

            this.client = window.supabase.createClient(
                window.CONFIG.supabase.url,
                window.CONFIG.supabase.anonKey,
                {
                    auth: {
                        autoRefreshToken: true,
                        persistSession: true,
                        detectSessionInUrl: false
                    },
                    global: {
                        headers: {
                            'apikey': window.CONFIG.supabase.anonKey
                        }
                    }
                }
            );

            // Tester la connexion
            await this.testConnection();
            this.isConnected = true;
            console.log('Supabase connecté avec succès');

            // Charger les données initiales
            await this.loadInitialData();

        } catch (error) {
            console.error('Erreur d\'initialisation Supabase:', error);
            await this.retryConnection();
        }
    }

    async testConnection() {
        try {
            const { data, error } = await this.client
                .from('products')
                .select('count')
                .limit(1);
            
            if (error) throw error;
            return true;
        } catch (error) {
            console.error('Test de connexion échoué:', error);
            throw error;
        }
    }

    async retryConnection() {
        if (this.retryCount < this.maxRetries) {
            this.retryCount++;
            console.log(`Nouvelle tentative de connexion (${this.retryCount}/${this.maxRetries})...`);
            
            await new Promise(resolve => setTimeout(resolve, this.retryDelay * this.retryCount));
            
            try {
                await this.init();
            } catch (error) {
                console.error(`Tentative ${this.retryCount} échouée:`, error);
            }
        } else {
            console.error('Échec de connexion à Supabase après plusieurs tentatives');
            this.isConnected = false;
        }
    }

    async loadInitialData() {
        try {
            console.log('Chargement des données initiales depuis Supabase...');
            
            // Charger les produits
            const products = await this.getProducts();
            if (products && products.length > 0) {
                console.log(`${products.length} produits chargés`);
            }
            
            // Charger les catégories
            const categories = await this.getCategories();
            if (categories && categories.length > 0) {
                console.log(`${categories.length} catégories chargées`);
            }
            
            // Charger les commandes (admin seulement)
            if (window.shop && window.shop.isAdmin) {
                const orders = await this.getOrders();
                if (orders && orders.length > 0) {
                    console.log(`${orders.length} commandes chargées`);
                }
            }
            
            console.log('Données initiales chargées avec succès');
            
        } catch (error) {
            console.error('Erreur lors du chargement des données:', error);
        }
    }

    // ============ CRUD BASIQUE ============
    async create(table, data) {
        try {
            const { data: result, error } = await this.client
                .from(table)
                .insert(data)
                .select()
                .single();
            
            if (error) throw error;
            return result;
        } catch (error) {
            console.error(`Erreur lors de la création dans ${table}:`, error);
            throw error;
        }
    }

    async read(table, filters = {}, options = {}) {
        try {
            let query = this.client.from(table).select('*');
            
            // Appliquer les filtres
            Object.entries(filters).forEach(([key, value]) => {
                if (value !== undefined && value !== null) {
                    query = query.eq(key, value);
                }
            });
            
            // Options de tri et limite
            if (options.orderBy) {
                query = query.order(options.orderBy, { ascending: options.ascending !== false });
            }
            
            if (options.limit) {
                query = query.limit(options.limit);
            }
            
            if (options.offset) {
                query = query.range(options.offset, options.offset + (options.limit || 50) - 1);
            }
            
            const { data, error } = await query;
            if (error) throw error;
            return data || [];
        } catch (error) {
            console.error(`Erreur lors de la lecture de ${table}:`, error);
            throw error;
        }
    }

    async update(table, id, data) {
        try {
            const { data: result, error } = await this.client
                .from(table)
                .update(data)
                .eq('id', id)
                .select()
                .single();
            
            if (error) throw error;
            return result;
        } catch (error) {
            console.error(`Erreur lors de la mise à jour de ${table}:`, error);
            throw error;
        }
    }

    async delete(table, id) {
        try {
            const { error } = await this.client
                .from(table)
                .delete()
                .eq('id', id);
            
            if (error) throw error;
            return true;
        } catch (error) {
            console.error(`Erreur lors de la suppression de ${table}:`, error);
            throw error;
        }
    }

    // ============ FONCTIONS SPÉCIFIQUES ============
    async adminLogin(username, password) {
        try {
            // Récupérer l'utilisateur admin
            const { data: admin, error } = await this.client
                .from('admin_users')
                .select('*')
                .eq('username', username)
                .eq('is_active', true)
                .single();
            
            if (error) throw error;
            
            if (!admin) {
                throw new Error('Utilisateur non trouvé');
            }
            
            // NOTE: Dans une application réelle, utiliser bcrypt pour vérifier le mot de passe
            // Pour cette démo, on utilise une vérification simple
            if (password === 'lamiti2024') {
                // Créer une session
                const sessionToken = this.generateSessionToken();
                await this.create('user_sessions', {
                    user_id: admin.id,
                    session_token: sessionToken,
                    expires_at: new Date(Date.now() + 3600000).toISOString() // 1 heure
                });
                
                return {
                    success: true,
                    admin: {
                        id: admin.id,
                        username: admin.username,
                        email: admin.email,
                        full_name: admin.full_name,
                        role: admin.role,
                        session_token: sessionToken
                    }
                };
            } else {
                throw new Error('Mot de passe incorrect');
            }
            
        } catch (error) {
            console.error('Erreur de connexion admin:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    async verifyAdminSession(sessionToken) {
        try {
            const { data: session, error } = await this.client
                .from('user_sessions')
                .select('*, admin_users(*)')
                .eq('session_token', sessionToken)
                .eq('is_active', true)
                .gt('expires_at', new Date().toISOString())
                .single();
            
            if (error || !session) {
                return { valid: false };
            }
            
            return {
                valid: true,
                admin: session.admin_users
            };
        } catch (error) {
            console.error('Erreur de vérification de session:', error);
            return { valid: false };
        }
    }

    async getProducts(filters = {}) {
        try {
            let query = this.client
                .from('products')
                .select('*')
                .eq('is_active', true);
            
            // Appliquer les filtres
            if (filters.category) {
                query = query.eq('category_name', filters.category);
            }
            
            if (filters.minPrice !== undefined) {
                query = query.gte('price', filters.minPrice);
            }
            
            if (filters.maxPrice !== undefined) {
                query = query.lte('price', filters.maxPrice);
            }
            
            if (filters.onSale) {
                query = query.eq('is_on_sale', true);
            }
            
            if (filters.featured) {
                query = query.eq('is_featured', true);
            }
            
            if (filters.search) {
                query = query.or(`name.ilike.%${filters.search}%,description.ilike.%${filters.search}%`);
            }
            
            // Tri
            if (filters.sort) {
                switch (filters.sort) {
                    case 'price-low':
                        query = query.order('price', { ascending: true });
                        break;
                    case 'price-high':
                        query = query.order('price', { ascending: false });
                        break;
                    case 'name':
                        query = query.order('name', { ascending: true });
                        break;
                    case 'newest':
                        query = query.order('added_at', { ascending: false });
                        break;
                    default:
                        query = query.order('is_featured', { ascending: false }).order('added_at', { ascending: false });
                }
            }
            
            // Pagination
            if (filters.limit) {
                query = query.limit(filters.limit);
            }
            
            if (filters.offset !== undefined) {
                query = query.range(filters.offset, filters.offset + (filters.limit || 50) - 1);
            }
            
            const { data, error } = await query;
            if (error) throw error;
            
            // Convertir le format Supabase vers le format local
            return (data || []).map(product => this.convertProductFormat(product));
        } catch (error) {
            console.error('Erreur lors de la récupération des produits:', error);
            return [];
        }
    }

    async getCategories() {
        try {
            const { data, error } = await this.client
                .from('categories')
                .select('*, subcategories(*)')
                .eq('is_active', true)
                .order('sort_order', { ascending: true });
            
            if (error) throw error;
            return data || [];
        } catch (error) {
            console.error('Erreur lors de la récupération des catégories:', error);
            return [];
        }
    }

    async getOrders(filters = {}) {
        try {
            let query = this.client.from('orders').select('*');
            
            if (filters.status && filters.status !== 'all') {
                query = query.eq('order_status', filters.status);
            }
            
            if (filters.customerEmail) {
                query = query.eq('customer_email', filters.customerEmail);
            }
            
            query = query.order('created_at', { ascending: false });
            
            if (filters.limit) {
                query = query.limit(filters.limit);
            }
            
            const { data, error } = await query;
            if (error) throw error;
            
            return (data || []).map(order => this.convertOrderFormat(order));
        } catch (error) {
            console.error('Erreur lors de la récupération des commandes:', error);
            return [];
        }
    }

    async getOrderByTrackingCode(trackingCode) {
        try {
            const { data, error } = await this.client
                .from('orders')
                .select('*')
                .eq('tracking_code', trackingCode)
                .single();
            
            if (error) throw error;
            return this.convertOrderFormat(data);
        } catch (error) {
            console.error('Erreur lors de la récupération de la commande:', error);
            return null;
        }
    }

    async createOrder(orderData) {
        try {
            // Vérifier le stock des produits
            for (const item of orderData.items) {
                const { data: product } = await this.client
                    .from('products')
                    .select('stock')
                    .eq('id', item.productId)
                    .single();
                
                if (!product || product.stock < item.quantity) {
                    throw new Error(`Stock insuffisant pour le produit ${item.productId}`);
                }
            }
            
            // Créer ou mettre à jour le client
            const customerData = {
                email: orderData.customer.email,
                first_name: orderData.customer.firstName,
                last_name: orderData.customer.lastName,
                phone: orderData.customer.phone,
                address: orderData.shippingAddress.address,
                city: orderData.shippingAddress.city,
                zip_code: orderData.shippingAddress.zipCode,
                country: orderData.shippingAddress.country,
                orders_count: 1,
                last_order_date: new Date().toISOString(),
                total_spent: orderData.total
            };
            
            const { data: customer } = await this.client
                .from('customers')
                .upsert(customerData, { onConflict: 'email' })
                .select()
                .single();
            
            // Créer la commande
            const orderToInsert = {
                id: orderData.id,
                customer_id: customer?.id,
                customer_email: orderData.customer.email,
                customer_first_name: orderData.customer.firstName,
                customer_last_name: orderData.customer.lastName,
                customer_phone: orderData.customer.phone,
                shipping_address: orderData.shippingAddress,
                items: orderData.items,
                total: orderData.total,
                subtotal: orderData.total,
                tax_amount: orderData.total * 0.18,
                payment_method: orderData.paymentMethod,
                order_status: 'pending',
                notes: orderData.notes,
                estimated_delivery: orderData.estimatedDelivery
            };
            
            const { data: order, error } = await this.client
                .from('orders')
                .insert(orderToInsert)
                .select()
                .single();
            
            if (error) throw error;
            
            // Ajouter l'historique du statut
            await this.client
                .from('order_status_history')
                .insert({
                    order_id: order.id,
                    new_status: 'pending',
                    note: 'Commande créée'
                });
            
            // Mettre à jour le stock des produits
            for (const item of orderData.items) {
                await this.client.rpc('decrement_stock', {
                    product_id: item.productId,
                    quantity: item.quantity
                });
            }
            
            // Créer une notification pour l'admin
            await this.createNotification({
                type: 'new_order',
                title: 'Nouvelle commande!',
                message: `Nouvelle commande de ${orderData.customer.firstName} ${orderData.customer.lastName} - ${orderData.total} FCFA`,
                related_id: order.id,
                related_type: 'order'
            });
            
            return this.convertOrderFormat(order);
            
        } catch (error) {
            console.error('Erreur lors de la création de la commande:', error);
            throw error;
        }
    }

    async updateOrderStatus(orderId, newStatus, note = null) {
        try {
            // Récupérer l'ancien statut
            const { data: order } = await this.client
                .from('orders')
                .select('order_status')
                .eq('id', orderId)
                .single();
            
            if (!order) {
                throw new Error('Commande non trouvée');
            }
            
            // Mettre à jour le statut
            const { data: updatedOrder, error } = await this.client
                .from('orders')
                .update({
                    order_status: newStatus,
                    updated_at: new Date().toISOString()
                })
                .eq('id', orderId)
                .select()
                .single();
            
            if (error) throw error;
            
            // Ajouter à l'historique
            await this.client
                .from('order_status_history')
                .insert({
                    order_id: orderId,
                    old_status: order.order_status,
                    new_status: newStatus,
                    note: note || `Statut changé de "${order.order_status}" à "${newStatus}"`
                });
            
            // Créer une notification pour le client
            const customer = await this.getOrderCustomer(orderId);
            if (customer) {
                await this.createNotification({
                    user_email: customer.email,
                    type: 'order_update',
                    title: 'Mise à jour de commande',
                    message: `Votre commande ${orderId} est maintenant "${newStatus}"`,
                    related_id: orderId,
                    related_type: 'order'
                });
            }
            
            return this.convertOrderFormat(updatedOrder);
            
        } catch (error) {
            console.error('Erreur lors de la mise à jour du statut:', error);
            throw error;
        }
    }

    async getOrderCustomer(orderId) {
        try {
            const { data: order } = await this.client
                .from('orders')
                .select('customer_email, customer_first_name, customer_last_name')
                .eq('id', orderId)
                .single();
            
            return order;
        } catch (error) {
            console.error('Erreur lors de la récupération du client:', error);
            return null;
        }
    }

    async createNotification(notificationData) {
        try {
            const notification = {
                type: notificationData.type,
                title: notificationData.title,
                message: notificationData.message,
                related_id: notificationData.related_id,
                related_type: notificationData.related_type,
                user_email: notificationData.user_email,
                metadata: notificationData.metadata || {}
            };
            
            const { data, error } = await this.client
                .from('notifications')
                .insert(notification)
                .select()
                .single();
            
            if (error) throw error;
            return data;
        } catch (error) {
            console.error('Erreur lors de la création de la notification:', error);
            throw error;
        }
    }

    async getNotifications(filters = {}) {
        try {
            let query = this.client
                .from('notifications')
                .select('*')
                .order('created_at', { ascending: false });
            
            if (filters.user_email) {
                query = query.eq('user_email', filters.user_email);
            }
            
            if (filters.is_read !== undefined) {
                query = query.eq('is_read', filters.is_read);
            }
            
            if (filters.limit) {
                query = query.limit(filters.limit);
            }
            
            const { data, error } = await query;
            if (error) throw error;
            return data || [];
        } catch (error) {
            console.error('Erreur lors de la récupération des notifications:', error);
            return [];
        }
    }

    async markNotificationAsRead(notificationId) {
        try {
            const { error } = await this.client
                .from('notifications')
                .update({
                    is_read: true,
                    read_at: new Date().toISOString()
                })
                .eq('id', notificationId);
            
            if (error) throw error;
            return true;
        } catch (error) {
            console.error('Erreur lors du marquage de la notification comme lue:', error);
            throw error;
        }
    }

    async getDashboardStats() {
        try {
            const { data, error } = await this.client
                .from('dashboard_stats')
                .select('*')
                .single();
            
            if (error) throw error;
            return data;
        } catch (error) {
            console.error('Erreur lors de la récupération des statistiques:', error);
            return null;
        }
    }

    async getLowStockProducts(threshold = 5) {
        try {
            const { data, error } = await this.client
                .from('products')
                .select('*')
                .lt('stock', threshold)
                .eq('is_active', true)
                .order('stock', { ascending: true });
            
            if (error) throw error;
            return (data || []).map(product => this.convertProductFormat(product));
        } catch (error) {
            console.error('Erreur lors de la récupération des produits en stock faible:', error);
            return [];
        }
    }

    // ============ CONVERSION DE FORMAT ============
    convertProductFormat(supabaseProduct) {
        return {
            id: supabaseProduct.id,
            name: supabaseProduct.name,
            description: supabaseProduct.description,
            category: supabaseProduct.category_name,
            subcategory: supabaseProduct.subcategory_name,
            price: parseFloat(supabaseProduct.price),
            originalPrice: supabaseProduct.original_price ? parseFloat(supabaseProduct.original_price) : null,
            stock: supabaseProduct.stock,
            images: supabaseProduct.images || [],
            sizes: supabaseProduct.sizes || [],
            colors: supabaseProduct.colors || [],
            featured: supabaseProduct.is_featured,
            onSale: supabaseProduct.is_on_sale,
            active: supabaseProduct.is_active,
            addedAt: supabaseProduct.added_at
        };
    }

    convertOrderFormat(supabaseOrder) {
        return {
            id: supabaseOrder.id,
            customer: {
                firstName: supabaseOrder.customer_first_name,
                lastName: supabaseOrder.customer_last_name,
                email: supabaseOrder.customer_email,
                phone: supabaseOrder.customer_phone
            },
            items: supabaseOrder.items,
            total: parseFloat(supabaseOrder.total),
            status: supabaseOrder.order_status,
            paymentMethod: supabaseOrder.payment_method,
            shippingAddress: supabaseOrder.shipping_address,
            trackingCode: supabaseOrder.tracking_code,
            orderDate: supabaseOrder.created_at,
            estimatedDelivery: supabaseOrder.estimated_delivery,
            adminRead: supabaseOrder.admin_read,
            notes: supabaseOrder.notes
        };
    }

    // ============ FONCTIONS UTILITAIRES ============
    generateSessionToken() {
        return 'sess_' + Math.random().toString(36).substr(2, 16) + '_' + Date.now().toString(36);
    }

    // ============ ABONNEMENTS EN TEMPS RÉEL ============
    setupRealtimeSubscriptions(callbacks = {}) {
        if (!this.client) return;
        
        // Abonnement aux nouvelles commandes
        if (callbacks.onNewOrder) {
            this.client
                .channel('orders')
                .on('postgres_changes', 
                    { event: 'INSERT', schema: 'public', table: 'orders' },
                    (payload) => {
                        callbacks.onNewOrder(this.convertOrderFormat(payload.new));
                    }
                )
                .subscribe();
        }
        
        // Abonnement aux mises à jour de commande
        if (callbacks.onOrderUpdate) {
            this.client
                .channel('order_updates')
                .on('postgres_changes',
                    { event: 'UPDATE', schema: 'public', table: 'orders' },
                    (payload) => {
                        callbacks.onOrderUpdate(this.convertOrderFormat(payload.new));
                    }
                )
                .subscribe();
        }
        
        // Abonnement aux notifications
        if (callbacks.onNewNotification) {
            this.client
                .channel('notifications')
                .on('postgres_changes',
                    { event: 'INSERT', schema: 'public', table: 'notifications' },
                    (payload) => {
                        callbacks.onNewNotification(payload.new);
                    }
                )
                .subscribe();
        }
        
        console.log('Abonnements en temps réel activés');
    }

    // ============ SYNCHRONISATION ============
    async syncLocalDataToSupabase(localData) {
        if (!this.isConnected) {
            console.warn('Supabase non connecté, synchronisation reportée');
            return false;
        }
        
        try {
            console.log('Début de la synchronisation vers Supabase...');
            
            // Synchroniser les produits
            if (localData.products && localData.products.length > 0) {
                await this.syncProducts(localData.products);
            }
            
            // Synchroniser les commandes
            if (localData.orders && localData.orders.length > 0) {
                await this.syncOrders(localData.orders);
            }
            
            console.log('Synchronisation terminée avec succès');
            return true;
            
        } catch (error) {
            console.error('Erreur lors de la synchronisation:', error);
            return false;
        }
    }

    async syncProducts(products) {
        try {
            for (const product of products) {
                const supabaseProduct = {
                    id: product.id,
                    name: product.name,
                    description: product.description,
                    category_name: product.category,
                    subcategory_name: product.subcategory,
                    price: product.price,
                    original_price: product.originalPrice,
                    stock: product.stock,
                    images: product.images,
                    sizes: product.sizes,
                    colors: product.colors,
                    is_featured: product.featured,
                    is_on_sale: product.onSale,
                    is_active: product.active,
                    added_at: product.addedAt
                };
                
                const { error } = await this.client
                    .from('products')
                    .upsert(supabaseProduct, { onConflict: 'id' });
                
                if (error) throw error;
            }
            
            console.log(`${products.length} produits synchronisés`);
        } catch (error) {
            console.error('Erreur lors de la synchronisation des produits:', error);
            throw error;
        }
    }

    async syncOrders(orders) {
        try {
            for (const order of orders) {
                const supabaseOrder = {
                    id: order.id,
                    customer_email: order.customer.email,
                    customer_first_name: order.customer.firstName,
                    customer_last_name: order.customer.lastName,
                    customer_phone: order.customer.phone,
                    shipping_address: order.shippingAddress,
                    items: order.items,
                    total: order.total,
                    subtotal: order.total,
                    tax_amount: order.total * 0.18,
                    payment_method: order.paymentMethod,
                    order_status: order.status,
                    tracking_code: order.trackingCode,
                    admin_read: order.adminRead,
                    estimated_delivery: order.estimatedDelivery,
                    created_at: order.orderDate
                };
                
                const { error } = await this.client
                    .from('orders')
                    .upsert(supabaseOrder, { onConflict: 'id' });
                
                if (error) throw error;
            }
            
            console.log(`${orders.length} commandes synchronisées`);
        } catch (error) {
            console.error('Erreur lors de la synchronisation des commandes:', error);
            throw error;
        }
    }
}

// Initialisation globale
let supabaseManager = null;

function initSupabase() {
    if (!supabaseManager) {
        supabaseManager = new SupabaseManager();
        window.supabaseManager = supabaseManager;
    }
    return supabaseManager;
}

// Fonctions d'aide globales
window.SupabaseUtils = {
    getManager: () => supabaseManager,
    
    async loginAdmin(username, password) {
        if (!supabaseManager) {
            await initSupabase();
        }
        return await supabaseManager.adminLogin(username, password);
    },
    
    async verifySession(sessionToken) {
        if (!supabaseManager) {
            await initSupabase();
        }
        return await supabaseManager.verifyAdminSession(sessionToken);
    },
    
    async trackOrder(trackingCode) {
        if (!supabaseManager) {
            await initSupabase();
        }
        return await supabaseManager.getOrderByTrackingCode(trackingCode);
    }
};

// Initialiser automatiquement quand le DOM est chargé
document.addEventListener('DOMContentLoaded', () => {
    // Délai pour s'assurer que Supabase.js est chargé
    setTimeout(() => {
        if (window.supabase && window.CONFIG) {
            initSupabase();
        } else {
            console.warn('Supabase ou CONFIG non chargés, réessai dans 1 seconde...');
            setTimeout(initSupabase, 1000);
        }
    }, 500);
});

// Exporter pour les modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { SupabaseManager, initSupabase };
}