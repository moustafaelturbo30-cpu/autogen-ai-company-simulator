// Main JavaScript for the Restaurant Website

document.addEventListener('DOMContentLoaded', function() {
  // Initialize all functionality
  initSearch();
  initFilters();
  initCartButtons();
  initRatingSystem();
  initPriceValidation();
  initCountryDetails();
});

// Search functionality
function initSearch() {
  const searchInput = document.getElementById('searchInput');
  const searchButton = document.getElementById('searchButton');
  const countryItems = document.querySelectorAll('.country-item');
  
  if (!searchInput || !searchButton) return;
  
  searchButton.addEventListener('click', performSearch);
  searchInput.addEventListener('keyup', function(event) {
    if (event.key === 'Enter') {
      performSearch();
    }
  });
  
  function performSearch() {
    const query = searchInput.value.toLowerCase().trim();
    let visibleCount = 0;
    
    countryItems.forEach(item => {
      const countryName = item.getAttribute('data-country-name').toLowerCase();
      if (query === '' || countryName.includes(query)) {
        item.style.display = 'flex';
        visibleCount++;
      } else {
        item.style.display = 'none';
      }
    });
    
    // Update count display if exists
    const countElement = document.getElementById('countryCount');
    if (countElement) {
      countElement.textContent = visibleCount;
    }
  }
}

// Filter functionality for dishes
function initFilters() {
  const filterButtons = document.querySelectorAll('.filter-btn');
  const dishCards = document.querySelectorAll('.dish-card');
  
  filterButtons.forEach(button => {
    button.addEventListener('click', function() {
      // Remove active class from all buttons
      filterButtons.forEach(btn => btn.classList.remove('active'));
      // Add active class to clicked button
      this.classList.add('active');
      
      const filter = this.getAttribute('data-filter');
      
      dishCards.forEach(card => {
        let show = false;
        
        switch(filter) {
          case 'all':
            show = true;
            break;
          case 'vegetarian':
            show = card.getAttribute('data-vegetarian') === 'true';
            break;
          case 'spicy':
            show = card.getAttribute('data-spicy') === 'true';
            break;
          case 'popular':
            const popularity = parseInt(card.getAttribute('data-popularity') || 0);
            show = popularity >= 80;
            break;
        }
        
        card.style.display = show ? 'block' : 'none';
      });
    });
  });
}

// Cart functionality (simulation)
function initCartButtons() {
  const cartButtons = document.querySelectorAll('.btn-add-to-cart, .btn-add-cart-large');
  
  cartButtons.forEach(button => {
    button.addEventListener('click', function() {
      const dishId = this.getAttribute('data-dish-id');
      simulateCartAdd(dishId);
    });
  });
  
  // Simulate order button
  const simulateOrderButtons = document.querySelectorAll('.btn-simulate-order');
  simulateOrderButtons.forEach(button => {
    button.addEventListener('click', function() {
      const dishId = this.getAttribute('data-dish-id');
      simulateOrder(dishId);
    });
  });
  
  // Wishlist button
  const wishlistButtons = document.querySelectorAll('.btn-wishlist');
  wishlistButtons.forEach(button => {
    button.addEventListener('click', function() {
      const dishId = this.getAttribute('data-dish-id');
      addToWishlist(dishId);
    });
  });
}

function simulateCartAdd(dishId) {
  // In a real app, this would make an API call
  showNotification('تمت إضافة الطبق إلى السلة بنجاح!', 'success');
  updateCartCounter();
}

function simulateOrder(dishId) {
  showNotification('تم محاكاة الطلب بنجاح! سيصلك تأكيد خلال دقائق.', 'info');
}

function addToWishlist(dishId) {
  showNotification('تمت إضافة الطبق إلى المفضلة!', 'success');
}

function updateCartCounter() {
  // This would update a cart counter in the UI
  console.log('Cart updated (simulation)');
}

// Rating system
function initRatingSystem() {
  // Star rating input
  const ratingStars = document.querySelectorAll('.rating-input i');
  ratingStars.forEach(star => {
    star.addEventListener('click', function() {
      const rating = this.getAttribute('data-rating');
      setRating(rating);
    });
  });
  
  // Submit review button
  const submitReviewButton = document.querySelector('.btn-submit-review');
  if (submitReviewButton) {
    submitReviewButton.addEventListener('click', submitReview);
  }
  
  // Rate dish buttons
  const rateButtons = document.querySelectorAll('.btn-rate');
  rateButtons.forEach(button => {
    button.addEventListener('click', function() {
      const dishId = this.getAttribute('data-dish-id');
      openRatingModal(dishId);
    });
  });
}

function setRating(rating) {
  const stars = document.querySelectorAll('.rating-input i');
  stars.forEach(star => {
    const starRating = star.getAttribute('data-rating');
    if (starRating <= rating) {
      star.classList.add('active');
      star.classList.remove('far');
      star.classList.add('fas');
    } else {
      star.classList.remove('active');
      star.classList.remove('fas');
      star.classList.add('far');
    }
  });
}

function submitReview() {
  const stars = document.querySelectorAll('.rating-input i.active');
  const reviewText = document.querySelector('.add-review textarea').value;
  
  if (stars.length === 0) {
    showNotification('يرجى اختيار تقييم قبل الإرسال', 'warning');
    return;
  }
  
  showNotification('تم إرسال تقييمك بنجاح! شكراً لك.', 'success');
  // Clear form
  setRating(0);
  document.querySelector('.add-review textarea').value = '';
}

function openRatingModal(dishId) {
  showNotification('فتح نافذة التقييم للطبق ' + dishId + ' (محاكاة)', 'info');
}

// Price validation
function initPriceValidation() {
  const validateButtons = document.querySelectorAll('.btn-price-validate');
  
  validateButtons.forEach(button => {
    button.addEventListener('click', function() {
      const dishId = this.getAttribute('data-dish-id');
      const currentPrice = parseFloat(this.getAttribute('data-dish-price'));
      validateDishPrice(dishId, currentPrice);
    });
  });
}

function validateDishPrice(dishId, currentPrice) {
  // In a real app, this would make an API call to /api/validate-price
  // For now, we'll simulate it
  
  showNotification('جاري التحقق من السعر...', 'info');
  
  // Simulate API call delay
  setTimeout(() => {
    // Simplified validation logic (same as in database.js)
    let basePrice = 0;
    
    // Mock ingredients count
    const mockIngredientsCount = Math.floor(Math.random() * 10) + 3;
    basePrice = mockIngredientsCount * 5;
    
    // Mock popularity
    const mockPopularity = Math.floor(Math.random() * 100);
    const popularityAdjustment = (mockPopularity / 100) * 0.5;
    
    const suggestedPrice = basePrice + popularityAdjustment;
    const minValidPrice = suggestedPrice * 0.85;
    const maxValidPrice = suggestedPrice * 1.15;
    
    const isValid = currentPrice >= minValidPrice && currentPrice <= maxValidPrice;
    
    const message = isValid 
      ? `السعر معتدل (${currentPrice} جنيه). السعر المقترح: ${suggestedPrice.toFixed(2)} جنيه`
      : `السعر يحتاج مراجعة (${currentPrice} جنيه). النطاق المقبول: ${minValidPrice.toFixed(2)} - ${maxValidPrice.toFixed(2)} جنيه`;
    
    const type = isValid ? 'success' : 'warning';
    
    showNotification(message, type);
  }, 1000);
}

// Country details modal
function initCountryDetails() {
  const detailButtons = document.querySelectorAll('.btn-details');
  
  detailButtons.forEach(button => {
    button.addEventListener('click', function() {
      const countryId = this.getAttribute('data-country-id');
      showCountryDetails(countryId);
    });
  });
}

function showCountryDetails(countryId) {
  // In a real app, this would fetch country details from API
  const mockDetails = {
    '1': { name: 'مصر', dishesCount: 15, avgPrice: 35.50, popularDish: 'كشري' },
    '2': { name: 'السعودية', dishesCount: 12, avgPrice: 65.75, popularDish: 'كبسة' },
    '3': { name: 'لبنان', dishesCount: 18, avgPrice: 42.30, popularDish: 'تبولة' },
    '4': { name: 'سوريا', dishesCount: 14, avgPrice: 38.90, popularDish: 'كباب' },
    '5': { name: 'المغرب', dishesCount: 16, avgPrice: 45.20, popularDish: 'حريرة' }
  };
  
  const details = mockDetails[countryId] || { name: 'دولة', dishesCount: 10, avgPrice: 30.00, popularDish: 'طبق تقليدي' };
  
  const message = `
    <strong>${details.name}</strong><br>
    عدد الأطباق: ${details.dishesCount}<br>
    متوسط السعر: ${details.avgPrice} جنيه<br>
    الطبق الأشهر: ${details.popularDish}
  `;
  
  showNotification(message, 'info');
}

// Notification system
function showNotification(message, type = 'info') {
  // Remove existing notification
  const existingNotification = document.querySelector('.custom-notification');
  if (existingNotification) {
    existingNotification.remove();
  }
  
  // Create notification element
  const notification = document.createElement('div');
  notification.className = `custom-notification notification-${type}`;
  notification.innerHTML = `
    <div class="notification-content">
      <span>${message}</span>
      <button class="notification-close">&times;</button>
    </div>
  `;
  
  // Add styles
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    background-color: ${getNotificationColor(type)};
    color: white;
    padding: 15px 20px;
    border-radius: 5px;
    box-shadow: 0 3px 10px rgba(0,0,0,0.2);
    z-index: 1000;
    min-width: 300px;
    max-width: 90%;
    animation: slideIn 0.3s ease;
  `;
  
  const contentStyle = `
    display: flex;
    justify-content: space-between;
    align-items: center;
  `;
  
  notification.querySelector('.notification-content').style.cssText = contentStyle;
  
  const closeButtonStyle = `
    background: none;
    border: none;
    color: white;
    font-size: 1.5em;
    cursor: pointer;
    margin-left: 15px;
    padding: 0;
    line-height: 1;
  `;
  
  notification.querySelector('.notification-close').style.cssText = closeButtonStyle;
  
  // Add close functionality
  notification.querySelector('.notification-close').addEventListener('click', function() {
    notification.style.animation = 'slideOut 0.3s ease';
    setTimeout(() => notification.remove(), 300);
  });
  
  // Auto-remove after 5 seconds
  document.body.appendChild(notification);
  setTimeout(() => {
    if (notification.parentNode) {
      notification.style.animation = 'slideOut 0.3s ease';
      setTimeout(() => notification.remove(), 300);
    }
  }, 5000);
  
  // Add keyframes for animation
  if (!document.querySelector('#notification-styles')) {
    const styleSheet = document.createElement('style');
    styleSheet.id = 'notification-styles';
    styleSheet.textContent = `
      @keyframes slideIn {
        from { top: -100px; opacity: 0; }
        to { top: 20px; opacity: 1; }
      }
      @keyframes slideOut {
        from { top: 20px; opacity: 1; }
        to { top: -100px; opacity: 0; }
      }
    `;
    document.head.appendChild(styleSheet);
  }
}

function getNotificationColor(type) {
  const colors = {
    'success': '#28a745',
    'error': '#dc3545',
    'warning': '#ffc107',
    'info': '#17a2b8'
  };
  return colors[type] || colors.info;
}

// Utility function to format currency
function formatCurrency(amount) {
  return new Intl.NumberFormat('ar-EG', {
    style: 'currency',
    currency: 'EGP',
    minimumFractionDigits: 2
  }).format(amount);
}