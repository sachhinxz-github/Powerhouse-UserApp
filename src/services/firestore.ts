import { collection, doc, getDocs, getDoc, setDoc, addDoc, query, where, Timestamp } from 'firebase/firestore';
import { db } from './firebaseConfig';

export interface PaymentMethod {
  id: string;
  brand: string;
  last4: string;
  expiryMonth: string;
  expiryYear: string;
  isDefault: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  membershipPlan: string;
  membershipExpiry: string;
  avatar: string | null;
  notificationPreferences?: {
    classReminders: boolean;
    promotions: boolean;
    workoutSummaries: boolean;
  };
  paymentMethods?: PaymentMethod[];
}

export interface Workout {
  id?: string;
  title: string;
  type: string;
  duration: string;
  intensity: 'Low' | 'Medium' | 'High';
  calories: string;
  image: string;
  exercises: string[];
  description?: string;
}

export interface GymClass {
  id?: string;
  title: string;
  time: string;
  instructor: string;
  spots: number;
  totalSpots: number;
  type: 'Yoga' | 'Strength' | 'Cardio' | 'CrossFit';
}

export interface Booking {
  id?: string;
  userId: string;
  classId: string;
  timestamp: Date | Timestamp;
}

// User Functions
export const getUserProfile = async (userId: string, retries = 1): Promise<UserProfile | null> => {
  try {
    const docRef = doc(db, 'users', userId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() } as UserProfile;
    }
    return null;
  } catch (error: any) {
    if (retries > 0) {
      console.warn('Retrying getUserProfile due to error:', error.message);
      // Wait 500ms before retrying
      await new Promise(resolve => setTimeout(resolve, 500));
      return getUserProfile(userId, retries - 1);
    }
    throw error;
  }
};

export const saveUserProfile = async (userId: string, data: Partial<UserProfile>) => {
  const docRef = doc(db, 'users', userId);
  await setDoc(docRef, data, { merge: true });
};

// Workout Functions
export const getWorkouts = async (): Promise<Workout[]> => {
  const querySnapshot = await getDocs(collection(db, 'workouts'));
  return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }) as Workout);
};

export const getWorkoutById = async (id: string): Promise<Workout | null> => {
  const docRef = doc(db, 'workouts', id);
  const docSnap = await getDoc(docRef);
  if (docSnap.exists()) {
    return { id: docSnap.id, ...docSnap.data() } as Workout;
  }
  return null;
};

// Class Functions
export const getClasses = async (): Promise<GymClass[]> => {
  const querySnapshot = await getDocs(collection(db, 'classes'));
  return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }) as GymClass);
};

// Booking Functions
export const bookClass = async (userId: string, classId: string) => {
  // Check if booking already exists
  const q = query(collection(db, 'bookings'), where('userId', '==', userId), where('classId', '==', classId));
  const snapshot = await getDocs(q);
  if (!snapshot.empty) {
    throw new Error('You have already booked this class.');
  }

  // Create booking
  await addDoc(collection(db, 'bookings'), {
    userId,
    classId,
    timestamp: Timestamp.now()
  });
};

export const getUserBookings = async (userId: string): Promise<Booking[]> => {
  const q = query(collection(db, 'bookings'), where('userId', '==', userId));
  const snapshot = await getDocs(q);
  return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }) as Booking);
};

// Seed Script
export const seedDatabase = async () => {
  const workoutsRef = collection(db, 'workouts');
  const classesRef = collection(db, 'classes');

  // Check if already seeded
  const workoutsSnap = await getDocs(workoutsRef);
  if (!workoutsSnap.empty) {
    console.log('Database already seeded!');
    return;
  }

  const dummyWorkouts = [
    { title: 'Full Body HIIT', type: 'High Intensity', duration: '45 Min', intensity: 'High', calories: '500 kcal', image: 'https://images.unsplash.com/photo-1601422407692-ec4eeec1d9b3?w=800&q=80', exercises: ['Burpees', 'Jump Squats', 'Mountain Climbers', 'High Knees', 'Plank Jacks'], description: 'A high-octane full-body workout designed to burn fat and increase cardiovascular endurance.' },
    { title: 'Core Crusher', type: 'Strength', duration: '30 Min', intensity: 'Medium', calories: '300 kcal', image: 'https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?w=800&q=80', exercises: ['Plank', 'Crunches', 'Leg Raises', 'Russian Twists', 'Bicycle Crunches'], description: 'Focused entirely on building core stability and carving out your abs.' },
    { title: 'Upper Body Pump', type: 'Strength', duration: '60 Min', intensity: 'High', calories: '600 kcal', image: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=800&q=80', exercises: ['Bench Press', 'Pull-ups', 'Overhead Press', 'Bicep Curls', 'Tricep Dips'], description: 'Build muscle and strength in your chest, back, shoulders, and arms.' },
    { title: 'Recovery Yoga', type: 'Flexibility', duration: '45 Min', intensity: 'Low', calories: '150 kcal', image: 'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=800&q=80', exercises: ['Downward Dog', 'Childs Pose', 'Cobra', 'Warrior II', 'Tree Pose'], description: 'Relax your mind and stretch your muscles with this gentle recovery flow.' }
  ];

  const dummyClasses = [
    { title: 'Sunrise Yoga', time: '06:00 AM', instructor: 'Sarah J.', spots: 15, totalSpots: 20, type: 'Yoga' },
    { title: 'CrossFit WOD', time: '08:00 AM', instructor: 'Mike T.', spots: 5, totalSpots: 12, type: 'CrossFit' },
    { title: 'HIIT Blast', time: '12:00 PM', instructor: 'Jessica R.', spots: 0, totalSpots: 15, type: 'Cardio' },
    { title: 'Powerlifting', time: '05:00 PM', instructor: 'David B.', spots: 3, totalSpots: 8, type: 'Strength' },
  ];

  for (const w of dummyWorkouts) {
    await addDoc(workoutsRef, w);
  }
  for (const c of dummyClasses) {
    await addDoc(classesRef, c);
  }
  console.log('Seeding complete!');
};
